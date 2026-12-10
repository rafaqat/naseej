"""The closed list of value transforms (docs/contracts.md §3).

`compile_chain` checks names and arguments once, at the request boundary. `run_chain` applies a compiled
chain to one value and raises `TransformError` when the value does not fit. A transform never guesses.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

Value = Any
Step = Callable[[Value], Value]
Chain = list[Step]


class TransformError(Exception):
    """A value that one step of a chain cannot handle."""


class InvalidTransform(ValueError):
    """A chain step with arguments that can never work."""


class UnknownTransform(InvalidTransform):
    """A chain step whose name is not on the closed list."""


def _show(value: Value) -> str:
    return repr(value) if isinstance(value, str) else repr(str(value))


def _tidy(number: float) -> int | float:
    """Drop float noise from unit maths, and print whole numbers as integers."""
    cleaned = float(f"{number:.12g}")
    return int(cleaned) if cleaned.is_integer() and abs(cleaned) < 1e15 else cleaned


_NUMBER = re.compile(r"[-+]?\d+(?:\.\d+)?")


def _trim(_: dict) -> Step:
    return lambda value: value.strip() if isinstance(value, str) else value


def _parse_number(_: dict) -> Step:
    def step(value: Value) -> Value:
        if isinstance(value, bool):
            raise TransformError(f"parse_number: no number in {_show(value)}")
        if isinstance(value, int | float):
            return value
        text = str(value)
        text = text.replace(",", "") if "." in text else text.replace(",", ".")
        found = _NUMBER.search(text)
        if not found:
            raise TransformError(f"parse_number: no number in {_show(value)}")
        return _tidy(float(found.group()))

    return step


_TRUE = {"yes", "y", "true", "1", "ja", "نعم"}
_FALSE = {"no", "n", "false", "0", "nein", "لا"}


def _parse_bool(_: dict) -> Step:
    def step(value: Value) -> bool:
        if isinstance(value, bool):
            return value
        text = str(_tidy(value) if isinstance(value, int | float) else value).strip().lower()
        if text in _TRUE:
            return True
        if text in _FALSE:
            return False
        raise TransformError(f"parse_bool: not a boolean: {_show(value)}")

    return step


# symbol -> (family, scale, offset): si_value = value * scale + offset
_UNITS: dict[str, tuple[str, float, float]] = {
    "mm": ("length", 0.001, 0.0),
    "cm": ("length", 0.01, 0.0),
    "m": ("length", 1.0, 0.0),
    "km": ("length", 1000.0, 0.0),
    "in": ("length", 0.0254, 0.0),
    "ft": ("length", 0.3048, 0.0),
    "mm2": ("area", 1e-6, 0.0),
    "cm2": ("area", 1e-4, 0.0),
    "m2": ("area", 1.0, 0.0),
    "ft2": ("area", 0.09290304, 0.0),
    "l": ("volume", 0.001, 0.0),
    "m3": ("volume", 1.0, 0.0),
    "ft3": ("volume", 0.028316846592, 0.0),
    "g": ("mass", 0.001, 0.0),
    "kg": ("mass", 1.0, 0.0),
    "t": ("mass", 1000.0, 0.0),
    "lb": ("mass", 0.45359237, 0.0),
    "w": ("power", 1.0, 0.0),
    "kw": ("power", 1000.0, 0.0),
    "mw": ("power", 1e6, 0.0),
    "btu/h": ("power", 0.29307107017222, 0.0),
    "tr": ("power", 3516.8528420667, 0.0),
    "s": ("time", 1.0, 0.0),
    "min": ("time", 60.0, 0.0),
    "h": ("time", 3600.0, 0.0),
    "c": ("temperature", 1.0, 273.15),
    "k": ("temperature", 1.0, 0.0),
    "f": ("temperature", 5 / 9, 273.15 - 32 * 5 / 9),
    "pa": ("pressure", 1.0, 0.0),
    "kpa": ("pressure", 1000.0, 0.0),
    "bar": ("pressure", 1e5, 0.0),
    "psi": ("pressure", 6894.757293168, 0.0),
    "l/s": ("flow", 0.001, 0.0),
    "m3/s": ("flow", 1.0, 0.0),
    "m3/h": ("flow", 1 / 3600, 0.0),
}


def _unit_of(symbol: Any) -> tuple[str, float, float]:
    found = _UNITS.get(str(symbol).strip().lower())
    if found is None:
        raise InvalidTransform(f"unit: unknown unit {symbol!r}")
    return found


def _unit(args: dict) -> Step:
    src, dst = args.get("from"), args.get("to")
    src_family, src_scale, src_offset = _unit_of(src)
    dst_family, dst_scale, dst_offset = _unit_of(dst)
    if src_family != dst_family:
        raise InvalidTransform(f"unit: cannot convert {src} ({src_family}) to {dst} ({dst_family})")

    def step(value: Value) -> Value:
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise TransformError(f"unit: not a number: {_show(value)}")
        return _tidy(((value * src_scale + src_offset) - dst_offset) / dst_scale)

    return step


def _enum_map(args: dict) -> Step:
    mapping = args.get("map")
    if not isinstance(mapping, dict) or not mapping:
        raise InvalidTransform("enum_map: 'map' must be a non-empty object")
    lookup = {str(key).strip().lower(): target for key, target in mapping.items()}
    has_default = "default" in args
    default = args.get("default")

    def step(value: Value) -> Value:
        key = str(value).strip().lower()
        if key in lookup:
            return lookup[key]
        if has_default:
            return default
        raise TransformError(f"enum_map: no entry for {_show(value)}")

    return step


MAX_PATTERN_LENGTH = 200
MAX_REGEX_INPUT_LENGTH = 1000


def _regex(name: str, args: dict, flags: int = 0) -> re.Pattern[str]:
    pattern = args.get("pattern")
    if not isinstance(pattern, str) or not pattern:
        raise InvalidTransform(f"{name}: 'pattern' must be a non-empty string")
    if len(pattern) > MAX_PATTERN_LENGTH:
        raise InvalidTransform(f"{name}: 'pattern' is longer than {MAX_PATTERN_LENGTH} characters")
    try:
        return re.compile(pattern, flags)
    except re.error as error:
        raise InvalidTransform(f"{name}: bad pattern {pattern!r}: {error}") from error


def _split(args: dict) -> Step:
    regex = _regex("split", args)
    group = args.get("group", 1)
    if isinstance(group, bool) or not isinstance(group, int) or not 1 <= group <= regex.groups:
        raise InvalidTransform(f"split: 'group' must be between 1 and {regex.groups}")

    def step(value: Value) -> Value:
        found = regex.search(_regex_input("split", value))
        if not found or found.group(group) is None:
            raise TransformError(f"split: no match for {_show(value)}")
        return found.group(group)

    return step


def _match(args: dict) -> Step:
    regex = _regex("match", args, re.IGNORECASE)

    def step(value: Value) -> Value:
        if not regex.search(_regex_input("match", value)):
            raise TransformError(f"match: no match for {_show(value)}")
        return value

    return step


def _format(args: dict) -> Step:
    template = args.get("template")
    if not isinstance(template, str) or template.count("{}") != 1:
        raise InvalidTransform("format: 'template' must contain '{}' exactly once")

    def step(value: Value) -> str:
        shown = _tidy(value) if isinstance(value, float) else value
        return template.replace("{}", str(shown))

    return step


TRANSFORMS: dict[str, Callable[[dict], Step]] = {
    "trim": _trim,
    "parse_number": _parse_number,
    "parse_bool": _parse_bool,
    "unit": _unit,
    "enum_map": _enum_map,
    "split": _split,
    "match": _match,
    "format": _format,
}


def _regex_input(name: str, value: Value) -> str:
    text = str(value)
    if len(text) > MAX_REGEX_INPUT_LENGTH:
        raise TransformError(f"{name}: value is longer than {MAX_REGEX_INPUT_LENGTH} characters")
    return text


def compile_chain(raw: list[dict]) -> Chain:
    chain: Chain = []
    for item in raw:
        name = item.get("name")
        factory = TRANSFORMS.get(name)
        if factory is None:
            raise UnknownTransform(f"unknown transform {name!r}; allowed: {', '.join(TRANSFORMS)}")
        args = item.get("args") or {}
        if not isinstance(args, dict):
            raise InvalidTransform(f"{name}: 'args' must be an object")
        chain.append(factory(args))
    return chain


def run_chain(chain: Chain, value: Value) -> Value:
    for step in chain:
        value = step(value)
    return value


def preview_items(items: list[dict]) -> list[dict]:
    """Run each item's chain over its values. Called in an isolated child: chains carry AI-written regexes."""
    out = []
    for item in items:
        chain = compile_chain(item["transforms"])
        results = []
        for value in item["values"]:
            try:
                results.append({"before": value, "after": run_chain(chain, value), "error": None})
            except TransformError as error:
                results.append({"before": value, "after": None, "error": str(error)})
        out.append({"id": item["id"], "results": results})
    return out
