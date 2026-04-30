import unittest

from fastapi.testclient import TestClient

import main_app


class HealthApiTests(unittest.TestCase):
    def test_health_endpoint_reports_ok(self):
        client = TestClient(main_app.app)
        response = client.get("/api/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")
        self.assertEqual(response.json()["app"], "lilly-companion")


if __name__ == "__main__":
    unittest.main()
