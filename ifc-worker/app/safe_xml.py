"""Refuse uploaded or drafted XML that carries a DTD, entity declarations or external references.

IDS 1.0 needs none of them, so any of them is refused before ifctester or xmlschema reads the document.
"""

from __future__ import annotations

from pathlib import Path
from xml.etree.ElementTree import ParseError

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import fromstring

from app.errors import WorkerError


def require_safe_xml(source: str | bytes | Path) -> None:
    """Raise `WorkerError` 422 `UNSAFE_XML` for a DTD or entity; malformed XML is left to the IDS check."""
    data = source.read_bytes() if isinstance(source, Path) else source
    try:
        fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except DefusedXmlException as error:
        raise WorkerError(
            422, "UNSAFE_XML", f"the XML declares a DTD or entities, which IDS never needs: {error}"
        ) from None
    except ParseError:
        return
