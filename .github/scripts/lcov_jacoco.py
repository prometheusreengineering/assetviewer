#!/usr/bin/env python3
"""Rewrites Vitest's lcov.info as the JaCoCo XML that coverage_report.py reads.

  lcov_jacoco.py <lcov.info> <out.xml>

coverage_report.py is shared with the Java repositories, which all have JaCoCo, so this keeps it unchanged. Only
line coverage carries over (DA records), which is all coverage_report.py reads. Each file becomes a <sourcefile> in a
<package> named after its directory from the repository root, so pass `--sources /` to coverage_report.py: the paths
are already complete.
Only the standard library.
"""
import os
import sys
import xml.etree.ElementTree as ET


def records(path):
    """(file path from the repository root, {line: hits}) for each record of an lcov file."""
    name, lines = None, {}
    with open(path, encoding="utf-8") as source:
        for raw in source:
            line = raw.strip()
            if line.startswith("SF:"):
                name, lines = line[3:], {}
            elif line.startswith("DA:") and name:
                number, hits = line[3:].split(",")[:2]
                lines[int(number)] = lines.get(int(number), 0) + int(hits)
            elif line == "end_of_record" and name:
                yield os.path.relpath(name).replace(os.sep, "/"), lines
                name = None


def main(argv):
    if len(argv) != 2:
        sys.exit(__doc__)
    report = ET.Element("report", name="vitest")
    packages = {}
    for path, lines in records(argv[0]):
        directory, _, file = path.rpartition("/")
        package = packages.get(directory)
        if package is None:
            package = packages[directory] = ET.SubElement(report, "package", name=directory)
        sourcefile = ET.SubElement(package, "sourcefile", name=file)
        for number in sorted(lines):
            covered = lines[number] > 0
            ET.SubElement(sourcefile, "line", nr=str(number), mi="0" if covered else "1", ci="1" if covered else "0")
    ET.ElementTree(report).write(argv[1], encoding="utf-8", xml_declaration=True)


if __name__ == "__main__":
    main(sys.argv[1:])
