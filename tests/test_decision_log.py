import unittest

from backend.decision_log import parse_decisions


class DecisionLogTests(unittest.TestCase):
    def test_all_controllers(self):
        for controller, prefix in (("ml", "RF"), ("xgboost", "MODEL"), ("logistic", "MODEL")):
            row = prefix + " AUTONOMOUS time=3.3 imsi=1 serving=1 candidate=2 delta=0.564991 "
            lines = [row + "valid=1 probability=0.61 action=HANDOVER",
                     row + "valid=1 probability=0.2 action=STAY",
                     row + "valid=0 action=INVALID",
                     row + "valid=1 probability=nan action=HANDOVER", "MODEL REQUEST"]
            result = parse_decisions("\n".join(lines), controller)
            self.assertEqual([r["action"] for r in result], ["HANDOVER", "STAY", "INVALID"])
            self.assertIsNone(result[-1]["handover_score"])
            self.assertEqual(result[0]["time_s"], 3.3)
            self.assertEqual(result[1]["handover_score"], 0.2)
            self.assertEqual(parse_decisions(lines[0], "rule"), [])
