import unittest

from mansur_core.auth import normalize_mobile, normalize_signup_mobile
from mansur_core.storage import DomainError


class MobileNumberRules(unittest.TestCase):
    def test_national_mobile_normalizes_for_login(self):
        self.assertEqual(normalize_mobile("9151504623"), "+989151504623")
        self.assertEqual(normalize_mobile("۰۹۱۵۱۵۰۴۶۲۳"), "+989151504623")

    def test_signup_requires_exact_ten_digits_without_prefix(self):
        self.assertEqual(normalize_signup_mobile("9151504623"), "+989151504623")
        for invalid in ("09151504623", "+989151504623", "915-150-4623", "915150462"):
            with self.subTest(mobile=invalid), self.assertRaises(DomainError):
                normalize_signup_mobile(invalid)


if __name__ == "__main__":
    unittest.main()
