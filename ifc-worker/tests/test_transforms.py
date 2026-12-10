import pytest

from app.transforms import TransformError, UnknownTransform, compile_chain, run_chain


def apply(value, *steps):
    return run_chain(compile_chain([{"name": name, "args": args} for name, args in steps]), value)


def error_of(value, *steps):
    with pytest.raises(TransformError) as info:
        apply(value, *steps)
    return str(info.value)


def test_empty_chain_copies_value():
    assert apply("Workset1") == "Workset1"


def test_trim():
    assert apply(" EI60 ", ("trim", {})) == "EI60"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("35 kW", 35),
        ("35,5 kW", 35.5),
        ("1,234.5 mm", 1234.5),
        ("-12.25", -12.25),
        (42.0, 42.0),
        ("60 min", 60),
    ],
)
def test_parse_number(text, expected):
    assert apply(text, ("parse_number", {})) == expected


def test_parse_number_without_digits_is_an_error():
    assert error_of("about forty", ("parse_number", {})) == "parse_number: no number in 'about forty'"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Yes", True),
        ("Y", True),
        ("ja", True),
        ("نعم", True),
        (1, True),
        ("No", False),
        ("nein", False),
        ("لا", False),
    ],
)
def test_parse_bool(raw, expected):
    assert apply(raw, ("parse_bool", {})) is expected


def test_parse_bool_rejects_other_text():
    assert error_of("maybe", ("parse_bool", {})) == "parse_bool: not a boolean: 'maybe'"


@pytest.mark.parametrize(
    ("value", "src", "dst", "expected"),
    [
        (35, "kW", "W", 35000),
        (900, "mm", "m", 0.9),
        (1, "TR", "W", 3516.8528420667),
        (12000, "BTU/h", "kW", 3.5168528421),
        (20, "C", "K", 293.15),
        (212, "F", "C", 100),
        (1, "m3/h", "l/s", 0.2777777778),
        (2, "bar", "kPa", 200),
    ],
)
def test_unit(value, src, dst, expected):
    assert apply(value, ("unit", {"from": src, "to": dst})) == pytest.approx(expected)


def test_unit_across_families_is_rejected_when_compiled():
    with pytest.raises(ValueError, match="unit: cannot convert kW \\(power\\) to mm \\(length\\)"):
        compile_chain([{"name": "unit", "args": {"from": "kW", "to": "mm"}}])


def test_enum_map_is_case_insensitive_after_trim():
    statuses = {"map": {"new": "NEW", "existing": "EXISTING"}}
    assert apply(" Existing ", ("enum_map", statuses)) == "EXISTING"


def test_enum_map_uses_default_and_errors_without_one():
    assert apply("Demolished", ("enum_map", {"map": {"new": "NEW"}, "default": "OTHER"})) == "OTHER"
    assert (
        error_of("Demolished", ("enum_map", {"map": {"new": "NEW"}})) == "enum_map: no entry for 'Demolished'"
    )


SIZE = {"pattern": r"(\d+)\s*[xX]\s*(\d+)"}


def test_split_returns_the_text_of_the_group():
    assert apply("900x2100", ("split", {**SIZE, "group": 1})) == "900"


def test_split_then_parse_number():
    assert apply("900x2100", ("split", {**SIZE, "group": 1}), ("parse_number", {})) == 900
    assert apply("900 X 2100", ("split", {**SIZE, "group": 2}), ("parse_number", {})) == 2100


def test_split_without_match_reports_the_value():
    assert error_of("900 by 2100", ("split", {**SIZE, "group": 1})) == "split: no match for '900 by 2100'"


def test_match_guards_a_classification():
    guard = ("match", {"pattern": "split ac|air ?con"})
    assert apply("Split AC 35kW", guard) == "Split AC 35kW"
    assert error_of("Planter Box", guard) == "match: no match for 'Planter Box'"


def test_format_prints_whole_numbers_as_integers():
    assert apply(60.0, ("format", {"template": "EI{}"})) == "EI60"
    assert apply(2.5, ("format", {"template": "{} h"})) == "2.5 h"


def test_fire_rating_chain_from_the_demo():
    assert apply("60 min", ("parse_number", {}), ("format", {"template": "EI{}"})) == "EI60"


def test_unknown_transform_name():
    with pytest.raises(UnknownTransform, match="eval"):
        compile_chain([{"name": "eval", "args": {}}])


@pytest.mark.parametrize(
    "step",
    [
        {"name": "split", "args": {"pattern": "("}},
        {"name": "split", "args": {"pattern": "(a)", "group": 0}},
        {"name": "format", "args": {"template": "no placeholder"}},
        {"name": "unit", "args": {"from": "parsec", "to": "m"}},
        {"name": "enum_map", "args": {"map": "NEW"}},
    ],
)
def test_bad_args_are_rejected_when_compiled(step):
    with pytest.raises(ValueError):
        compile_chain([step])
