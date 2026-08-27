"""A capped dataset must stay representative of every country in it."""

from gorto_ml.prepare_dataset import _balanced_order

COUNTRIES = ("India", "China_MotorBike")


def _pairs(india: int, china: int) -> dict[str, dict]:
    pairs = {f"India_{i:06d}": {"country": "India"} for i in range(india)}
    pairs.update({f"China_MotorBike_{i:06d}": {"country": "China_MotorBike"} for i in range(china)})
    return pairs


def test_interleaves_countries_rather_than_sorting_alphabetically():
    order = _balanced_order(_pairs(india=100, china=100), COUNTRIES)
    first_ten = [entry["country"] for _, entry in order[:10]]

    assert set(first_ten) == {"India", "China_MotorBike"}


def test_a_small_cap_still_draws_from_both_countries():
    order = _balanced_order(_pairs(india=7706, china=1977), COUNTRIES)
    countries = [entry["country"] for _, entry in order[:200]]

    assert countries.count("India") > 0
    assert countries.count("China_MotorBike") > 0


def test_keeps_every_image_when_nothing_is_capped():
    order = _balanced_order(_pairs(india=50, china=20), COUNTRIES)

    assert len(order) == 70


def test_drains_the_larger_country_after_the_smaller_runs_out():
    order = _balanced_order(_pairs(india=10, china=2), COUNTRIES)
    countries = [entry["country"] for _, entry in order]

    assert countries.count("India") == 10
    assert countries.count("China_MotorBike") == 2
    # The tail must be the country that still had images left.
    assert countries[-1] == "India"


def test_handles_an_empty_input():
    assert _balanced_order({}, COUNTRIES) == []
