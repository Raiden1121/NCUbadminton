from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class RequestBasedBillingConfigurationTest(unittest.TestCase):
    def test_both_cloud_run_containers_explicitly_enable_cpu_throttling(self):
        pulumi_source = (ROOT / "infra" / "__main__.py").read_text()

        self.assertEqual(
            pulumi_source.count("cpu_idle=True"),
            2,
            "API and Cloud SQL Auth Proxy containers must use request-based billing",
        )

    def test_both_deploy_steps_pass_cpu_throttling_flag(self):
        workflow_source = (ROOT / ".github" / "workflows" / "deploy.yml").read_text()

        api_start = workflow_source.index('gcloud run deploy "${SERVICE}"')
        jobs_start = workflow_source.index('gcloud run deploy "${JOBS_SERVICE}"')

        api_block = workflow_source[api_start:jobs_start]
        jobs_block = workflow_source[jobs_start:]

        self.assertIn("--cpu-throttling \\", api_block)
        self.assertIn("--cpu-throttling \\", jobs_block)
        self.assertLess(api_block.index("--cpu-throttling"), api_block.index("--container api"))
        self.assertLess(jobs_block.index("--cpu-throttling"), jobs_block.index("--container api"))


if __name__ == "__main__":
    unittest.main()
