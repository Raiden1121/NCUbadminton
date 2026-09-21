import pulumi
import pulumi_gcp as gcp


config = pulumi.Config()
project_id = config.require("gcpProject")
region = config.get("gcpRegion") or "asia-east1"
firebase_site_id = config.get("firebaseSiteId") or "ncu-mis-badminton"
deploy_services = config.get_bool("deployServices")
if deploy_services is None:
    # Preserve the original behavior for existing stacks that predate the
    # foundation/app split. New stacks should set this explicitly to false
    # for their first foundation-only apply.
    deploy_services = True
api_image = config.get("apiImage")
api_base_url = config.get("apiBaseUrl")
frontend_url = config.get("frontendUrl")
portal_redirect_uri = config.get("portalRedirectUri") or (
    f"{api_base_url}/api/v1/auth/portal/callback" if api_base_url else ""
)
portal_client_id = config.get("portalClientId")
portal_auth_url = config.get("portalAuthUrl") or "https://portal.ncu.edu.tw/oauth2/authorization"
portal_token_url = config.get("portalTokenUrl") or "https://portal.ncu.edu.tw/oauth2/token"
portal_userinfo_url = config.get("portalUserinfoUrl") or "https://portal.ncu.edu.tw/apis/oauth/v1/info"
portal_scopes = config.get("portalScopes") or "identifier chinese-name student-id academy-records faculty-records email"
trust_proxy_hops = config.get("trustProxyHops") or "1"
gmail_smtp_user = config.get("gmailSmtpUser")
gmail_smtp_host = config.get("gmailSmtpHost") or "smtp.gmail.com"
gmail_smtp_port = config.get_int("gmailSmtpPort") or 465
email_from = config.get("emailFrom")
sql_tier = config.get("sqlTier") or "db-f1-micro"
sql_edition = config.get("sqlEdition") or "ENTERPRISE"
db_name = config.get("dbName") or "badminton"
db_user = config.get("dbUser") or "badminton"
db_password = config.require_secret("dbPassword")

if deploy_services:
    missing_runtime_config = [
        name
        for name, value in {
            "apiImage": api_image,
            "apiBaseUrl": api_base_url,
            "frontendUrl": frontend_url,
            "portalClientId": portal_client_id,
            "gmailSmtpUser": gmail_smtp_user,
            "emailFrom": email_from,
        }.items()
        if not value
    ]
    if missing_runtime_config:
        raise ValueError(
            "The following Pulumi config values are required when deployServices=true: "
            + ", ".join(missing_runtime_config)
        )
    internal_job_token = config.require_secret("internalJobToken")
else:
    internal_job_token = None


services = [
    "artifactregistry.googleapis.com",
    "cloudtasks.googleapis.com",
    "cloudscheduler.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "sqladmin.googleapis.com",
    "storage.googleapis.com",
]
enabled_services = [
    gcp.projects.Service(
        f"enable-{service.split('.')[0]}",
        project=project_id,
        service=service,
        disable_on_destroy=False,
    )
    for service in services
]


def foundation_options(*dependencies):
    """Wait for Google API activation before creating dependent resources."""
    return pulumi.ResourceOptions(depends_on=[*enabled_services, *dependencies])


runtime = gcp.serviceaccount.Account(
    "api-runtime",
    account_id="ncu-mis-badminton-api",
    display_name="NCU MIS Badminton Cloud Run runtime",
    project=project_id,
    opts=foundation_options(),
)
task_invoker = gcp.serviceaccount.Account(
    "task-invoker",
    account_id="ncu-mis-badminton-tasks",
    display_name="NCU MIS Badminton scheduled task invoker",
    project=project_id,
    opts=foundation_options(),
)

repository = gcp.artifactregistry.Repository(
    "api-images",
    project=project_id,
    location=region,
    repository_id="ncu-mis-badminton",
    description="Container images for the NCU MIS Badminton API",
    format="DOCKER",
    opts=foundation_options(),
)

uploads = gcp.storage.Bucket(
    "uploads",
    project=project_id,
    name=f"{project_id}-ncu-mis-badminton-uploads",
    location=region,
    uniform_bucket_level_access=True,
    public_access_prevention="enforced",
    versioning=gcp.storage.BucketVersioningArgs(enabled=True),
    lifecycle_rules=[
        gcp.storage.BucketLifecycleRuleArgs(
            action=gcp.storage.BucketLifecycleRuleActionArgs(type="Delete"),
            condition=gcp.storage.BucketLifecycleRuleConditionArgs(age=365),
        )
    ],
    opts=foundation_options(),
)

database = gcp.sql.DatabaseInstance(
    "postgres",
    project=project_id,
    region=region,
    database_version="POSTGRES_16",
    deletion_protection=True,
    settings=gcp.sql.DatabaseInstanceSettingsArgs(
        tier=sql_tier,
        edition=sql_edition,
        availability_type="ZONAL",
        disk_type="PD_SSD",
        disk_autoresize=True,
        backup_configuration=gcp.sql.DatabaseInstanceSettingsBackupConfigurationArgs(
            enabled=True,
            point_in_time_recovery_enabled=True,
        ),
        ip_configuration=gcp.sql.DatabaseInstanceSettingsIpConfigurationArgs(
            # Direct client access is not allowed by authorized networks. The
            # Cloud Run sidecar below connects through the Cloud SQL Auth Proxy.
            ipv4_enabled=True,
            # The Auth Proxy always uses TLS, so requiring encryption costs
            # nothing here. It matters if an authorized network is ever added
            # for debugging: without it, that would expose a plaintext-capable
            # database on a public IP with a known username.
            ssl_mode="ENCRYPTED_ONLY",
        ),
    ),
    opts=foundation_options(),
)
database_schema = gcp.sql.Database(
    "database",
    project=project_id,
    instance=database.name,
    name=db_name,
    opts=foundation_options(database),
)
database_user = gcp.sql.User(
    "database-user",
    project=project_id,
    instance=database.name,
    name=db_user,
    password=db_password,
    opts=foundation_options(database),
)

def create_secret(resource_name: str, secret_id: str):
    return gcp.secretmanager.Secret(
        resource_name,
        project=project_id,
        secret_id=secret_id,
        replication=gcp.secretmanager.SecretReplicationArgs(auto=gcp.secretmanager.SecretReplicationAutoArgs()),
        opts=foundation_options(),
    )


session_secret = create_secret("session-token-pepper", "ncu-mis-badminton-session-token-pepper")
qr_secret = create_secret("qr-token-pepper", "ncu-mis-badminton-qr-token-pepper")
premium_code_secret = create_secret("premium-code-pepper", "ncu-mis-badminton-premium-code-pepper")
portal_secret = create_secret("portal-client-secret", "ncu-mis-badminton-portal-client-secret")
database_secret = create_secret("database-url", "ncu-mis-badminton-database-url")
internal_job_secret = create_secret("internal-job-token", "ncu-mis-badminton-internal-job-token")
gmail_smtp_app_password_secret = create_secret("gmail-smtp-app-password", "ncu-mis-badminton-gmail-smtp-app-password")
managed_secrets = [
    session_secret,
    qr_secret,
    premium_code_secret,
    portal_secret,
    database_secret,
    internal_job_secret,
    gmail_smtp_app_password_secret,
]

for index, secret in enumerate(managed_secrets):
    gcp.secretmanager.SecretIamMember(
        f"secret-runtime-access-{index}",
        project=project_id,
        secret_id=secret.secret_id,
        role="roles/secretmanager.secretAccessor",
        member=runtime.email.apply(lambda email: f"serviceAccount:{email}"),
        opts=foundation_options(runtime, secret),
    )

gcp.projects.IAMMember(
    "runtime-cloudsql-client",
    project=project_id,
    role="roles/cloudsql.client",
    member=runtime.email.apply(lambda email: f"serviceAccount:{email}"),
    opts=foundation_options(runtime),
)
gcp.storage.BucketIAMMember(
    "runtime-upload-writer",
    bucket=uploads.name,
    role="roles/storage.objectCreator",
    member=runtime.email.apply(lambda email: f"serviceAccount:{email}"),
    opts=foundation_options(runtime, uploads),
)

gcp.serviceaccount.IAMMember(
    "runtime-self-signer",
    service_account_id=runtime.name,
    role="roles/iam.serviceAccountTokenCreator",
    member=runtime.email.apply(lambda email: f"serviceAccount:{email}"),
    opts=foundation_options(runtime),
)

tasks = gcp.cloudtasks.Queue(
    "notification-email",
    project=project_id,
    location=region,
    name="notification-email",
    rate_limits=gcp.cloudtasks.QueueRateLimitsArgs(max_concurrent_dispatches=5),
    retry_config=gcp.cloudtasks.QueueRetryConfigArgs(
        max_attempts=8,
        max_backoff="3600s",
        max_retry_duration="86400s",
        max_doublings=4,
    ),
    opts=foundation_options(),
)


def secret_env(name: str, secret):
    return gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(
        name=name,
        value_source=gcp.cloudrunv2.ServiceTemplateContainerEnvValueSourceArgs(
            secret_key_ref=gcp.cloudrunv2.ServiceTemplateContainerEnvValueSourceSecretKeyRefArgs(
                secret=secret.secret_id,
                version="latest",
            )
        ),
    )

def service_envs(service_mode: str):
    return [
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="NODE_ENV", value="production"),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="SERVICE_MODE", value=service_mode),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="GCP_PROJECT_ID", value=project_id),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="GCP_REGION", value=region),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="TRUST_PROXY_HOPS", value=trust_proxy_hops),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="SESSION_COOKIE_NAME", value="__session"),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="FRONTEND_URL", value=frontend_url),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="PORTAL_CLIENT_ID", value=portal_client_id),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="PORTAL_AUTH_URL", value=portal_auth_url),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="PORTAL_TOKEN_URL", value=portal_token_url),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="PORTAL_USERINFO_URL", value=portal_userinfo_url),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="PORTAL_REDIRECT_URI", value=portal_redirect_uri),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="PORTAL_SCOPES", value=portal_scopes),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="GCS_BUCKET_NAME", value=uploads.name),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="GMAIL_SMTP_USER", value=gmail_smtp_user),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="GMAIL_SMTP_HOST", value=gmail_smtp_host),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="GMAIL_SMTP_PORT", value=str(gmail_smtp_port)),
        gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name="EMAIL_FROM", value=email_from),
        secret_env("DATABASE_URL", database_secret),
        secret_env("SESSION_TOKEN_PEPPER", session_secret),
        secret_env("QR_TOKEN_PEPPER", qr_secret),
        secret_env("PREMIUM_CODE_PEPPER", premium_code_secret),
        secret_env("PORTAL_CLIENT_SECRET", portal_secret),
        secret_env("INTERNAL_JOB_TOKEN", internal_job_secret),
        secret_env("GMAIL_SMTP_APP_PASSWORD", gmail_smtp_app_password_secret),
    ]


def create_cloud_run_service(resource_name: str, service_name: str, service_mode: str, ingress: str):
    return gcp.cloudrunv2.Service(
        resource_name,
        project=project_id,
        name=service_name,
        location=region,
        ingress=ingress,
        template=gcp.cloudrunv2.ServiceTemplateArgs(
            service_account=runtime.email,
            scaling=gcp.cloudrunv2.ServiceTemplateScalingArgs(min_instance_count=0, max_instance_count=3),
            containers=[
                gcp.cloudrunv2.ServiceTemplateContainerArgs(
                    name="api",
                    image=api_image,
                    ports=gcp.cloudrunv2.ServiceTemplateContainerPortsArgs(container_port=3000),
                    resources=gcp.cloudrunv2.ServiceTemplateContainerResourcesArgs(
                        limits={"cpu": "1", "memory": "512Mi"},
                        cpu_idle=True,
                        startup_cpu_boost=True,
                    ),
                    depends_ons=["cloud-sql-proxy"],
                    envs=service_envs(service_mode),
                ),
                gcp.cloudrunv2.ServiceTemplateContainerArgs(
                    name="cloud-sql-proxy",
                    image="gcr.io/cloud-sql-connectors/cloud-sql-proxy:2.14.3",
                    args=["--structured-logs", "--address=0.0.0.0", "--port=5432", database.connection_name],
                    resources=gcp.cloudrunv2.ServiceTemplateContainerResourcesArgs(
                        limits={"cpu": "0.25", "memory": "256Mi"},
                        cpu_idle=True,
                    ),
                    startup_probe=gcp.cloudrunv2.ServiceTemplateContainerStartupProbeArgs(
                        tcp_socket=gcp.cloudrunv2.ServiceTemplateContainerStartupProbeTcpSocketArgs(port=5432),
                        failure_threshold=30,
                        period_seconds=2,
                        timeout_seconds=2,
                    ),
                ),
            ],
        ),
        opts=pulumi.ResourceOptions.merge(
            foundation_options(runtime, database, *managed_secrets),
            pulumi.ResourceOptions(ignore_changes=["template.containers[0].image"]),
        ),
    )


# Enabling the Firebase APIs is not enough: the GCP project must also be
# registered with Firebase (the addFirebase call) before any Firebase resource
# can be created. Without this, creating a Hosting site fails with a misleading
# "403 The caller does not have permission". This is a one-way door -- Firebase
# cannot be removed from a project -- so destroying the stack leaves it in place.
firebase_project = gcp.firebase.Project(
    "firebase",
    project=project_id,
    opts=foundation_options(),
)

firebase = gcp.firebase.HostingSite(
    "hosting",
    project=project_id,
    site_id=firebase_site_id,
    opts=foundation_options(firebase_project),
)

api = None
jobs = None
no_show_job = None
cleanup_job = None
email_job = None

if deploy_services:
    api = create_cloud_run_service("api", "ncu-mis-badminton-api", "api", "INGRESS_TRAFFIC_ALL")
    jobs = create_cloud_run_service("jobs", "ncu-mis-badminton-jobs", "jobs", "INGRESS_TRAFFIC_INTERNAL_ONLY")
    gcp.cloudrunv2.ServiceIamMember(
        "api-public-invoker",
        project=project_id,
        location=region,
        name=api.name,
        role="roles/run.invoker",
        member="allUsers",
        opts=foundation_options(api),
    )
    gcp.cloudrunv2.ServiceIamMember(
        "jobs-scheduler-invoker",
        project=project_id,
        location=region,
        name=jobs.name,
        role="roles/run.invoker",
        member=task_invoker.email.apply(lambda email: f"serviceAccount:{email}"),
        opts=foundation_options(jobs, task_invoker),
    )

    no_show_job = gcp.cloudscheduler.Job(
        "no-show-job",
        project=project_id,
        region=region,
        schedule="*/5 * * * *",
        time_zone="Asia/Taipei",
        http_target=gcp.cloudscheduler.JobHttpTargetArgs(
            uri=jobs.uri.apply(lambda uri: f"{uri}/internal/jobs/no-show"),
            http_method="POST",
            headers=internal_job_token.apply(lambda token: {"x-internal-job-token": token}),
            oidc_token=gcp.cloudscheduler.JobHttpTargetOidcTokenArgs(service_account_email=task_invoker.email),
        ),
        opts=foundation_options(jobs, task_invoker, internal_job_secret),
    )

    cleanup_job = gcp.cloudscheduler.Job(
        "cleanup-job",
        project=project_id,
        region=region,
        schedule="*/10 * * * *",
        time_zone="Asia/Taipei",
        http_target=gcp.cloudscheduler.JobHttpTargetArgs(
            uri=jobs.uri.apply(lambda uri: f"{uri}/internal/jobs/cleanup"),
            http_method="POST",
            headers=internal_job_token.apply(lambda token: {"x-internal-job-token": token}),
            oidc_token=gcp.cloudscheduler.JobHttpTargetOidcTokenArgs(service_account_email=task_invoker.email),
        ),
        opts=foundation_options(jobs, task_invoker, internal_job_secret),
    )

    email_job = gcp.cloudscheduler.Job(
        "email-job",
        project=project_id,
        region=region,
        schedule="* * * * *",
        time_zone="Asia/Taipei",
        http_target=gcp.cloudscheduler.JobHttpTargetArgs(
            uri=jobs.uri.apply(lambda uri: f"{uri}/internal/jobs/email"),
            http_method="POST",
            headers=internal_job_token.apply(lambda token: {"x-internal-job-token": token}),
            oidc_token=gcp.cloudscheduler.JobHttpTargetOidcTokenArgs(service_account_email=task_invoker.email),
        ),
        opts=foundation_options(jobs, task_invoker, internal_job_secret),
    )

error_alert = gcp.monitoring.AlertPolicy(
    "api-5xx-alert",
    project=project_id,
    display_name="NCU MIS Badminton API 5xx rate",
    combiner="OR",
    conditions=[
        gcp.monitoring.AlertPolicyConditionArgs(
            display_name="Cloud Run 5xx responses",
            condition_threshold=gcp.monitoring.AlertPolicyConditionConditionThresholdArgs(
                filter='resource.type="cloud_run_revision" AND metric.type="run.googleapis.com/request_count" AND metric.labels.response_code_class="5xx"',
                comparison="COMPARISON_GT",
                threshold_value=0,
                duration="300s",
                aggregations=[
                    gcp.monitoring.AlertPolicyConditionConditionThresholdAggregationArgs(
                        alignment_period="60s",
                        per_series_aligner="ALIGN_RATE",
                    )
                ],
            ),
        )
    ],
    opts=foundation_options(),
)

pulumi.export("firebaseHostingSite", firebase.site_id)
pulumi.export("artifactRegistryRepository", repository.name)
pulumi.export("cloudSqlInstanceConnectionName", database.connection_name)
pulumi.export("uploadsBucket", uploads.name)
pulumi.export("notificationQueue", tasks.name)
pulumi.export("enabledServices", [service.service for service in enabled_services])
if deploy_services:
    pulumi.export("apiUrl", api.uri)
    pulumi.export("jobsUrl", jobs.uri)
    pulumi.export("noShowJob", no_show_job.name)
    pulumi.export("cleanupJob", cleanup_job.name)
    pulumi.export("emailJob", email_job.name)
