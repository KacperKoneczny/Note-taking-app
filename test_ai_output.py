"""Tests for ai.py's command-line output on Windows.

Run with `.venv/bin/python -m unittest test_ai_output -v`. No network requests are made.

When Windows redirects a script's output to a file or pipe, Python (before 3.15) encodes it with
the Windows code page, such as cp1252. An io.TextIOWrapper around a BytesIO in that encoding
stands in for that redirected output here.
"""
import importlib
import io
import random
import sys
import unittest

import ai

# Before the fix ai.py has no use_utf8_output, so this does nothing and the real error shows.
use_utf8_output = getattr(ai, "use_utf8_output", lambda streams=None: None)

WINDOWS_ENCODINGS = ("cp1252", "cp1251", "cp932")
SEED = 20240601
RANDOM_STRINGS = 300

# Characters the random strings are built from: ASCII, Latin-1, symbols, CJK, emoji, newlines.
ASCII = [chr(c) for c in range(0x20, 0x7F)]
LATIN_1 = [chr(c) for c in range(0xA1, 0x100)]
SYMBOLS = ["→", "✓", "★", "—", "…", "€"]
CJK = ["日", "本", "語", "中", "文", "한", "글", "ア", "イ"]
EMOJI = ["😀", "🚀", "🎉", "👍", "🐍"]
ALL_CHARS = ASCII + LATIN_1 + SYMBOLS + CJK + EMOJI + ["\n"]


def encodable(ch, encoding):
    try:
        ch.encode(encoding)
    except UnicodeEncodeError:
        return False
    return True


def random_strings(encoding, count=RANDOM_STRINGS, seed=SEED):
    """Strings that each hold at least one character the encoding can't represent."""
    rng = random.Random(seed)
    unencodable = [ch for ch in ALL_CHARS if not encodable(ch, encoding)]
    for _ in range(count):
        chars = [rng.choice(ALL_CHARS) for _ in range(rng.randint(0, 40))]
        chars.insert(rng.randint(0, len(chars)), rng.choice(unencodable))
        yield "".join(chars)


def print_to_windows_stream(text, encoding):
    """Prints text the way ai.py would to a redirected Windows stdout. Returns the bytes written."""
    buf = io.BytesIO()
    stream = io.TextIOWrapper(buf, encoding=encoding)
    use_utf8_output([stream])
    print(text, file=stream)
    stream.flush()
    return buf.getvalue()


class WindowsOutputEncodingTests(unittest.TestCase):
    """Bug condition: printing text a Windows code page can't hold must still work, as UTF-8."""

    def test_concrete_text_prints_as_utf8(self):
        text = "→ ✓ 日本"
        for encoding in WINDOWS_ENCODINGS:
            with self.subTest(encoding=encoding):
                written = print_to_windows_stream(text, encoding)
                self.assertEqual(written, (text + "\n").encode("utf-8"))

    def test_random_unencodable_text_prints_as_utf8(self):
        """**Validates: Requirements 1.9, 2.9**"""
        for encoding in WINDOWS_ENCODINGS:
            with self.subTest(encoding=encoding):
                for text in random_strings(encoding):
                    try:
                        written = print_to_windows_stream(text, encoding)
                    except UnicodeEncodeError as exc:
                        self.fail(f"{encoding}: {exc!r} for {text!r}")
                    if written != (text + "\n").encode("utf-8"):
                        self.fail(f"{encoding}: wrote {written!r} for {text!r}")


def any_strings(count=RANDOM_STRINGS, seed=SEED):
    """Random strings from every character group, including ones any encoding can hold."""
    rng = random.Random(seed)
    for _ in range(count):
        yield "".join(rng.choice(ALL_CHARS) for _ in range(rng.randint(0, 40)))


def print_to_utf8_stream(text, errors, fix):
    """Prints text to a UTF-8 stream, as on macOS. Returns the bytes written and stream.errors."""
    buf = io.BytesIO()
    stream = io.TextIOWrapper(buf, encoding="utf-8", errors=errors)
    if fix:
        use_utf8_output([stream])
    print(text, file=stream)
    stream.flush()
    return buf.getvalue(), stream.errors


class PreservationTests(unittest.TestCase):
    """Preservation: output that already works, and importing ai, stay exactly as they are."""

    def test_utf8_output_is_unchanged(self):
        """**Validates: Requirements 3.8**"""
        for errors in ("strict", "backslashreplace"):
            with self.subTest(errors=errors):
                for text in any_strings():
                    plain = print_to_utf8_stream(text, errors, fix=False)
                    fixed = print_to_utf8_stream(text, errors, fix=True)
                    if fixed != plain:
                        self.fail(f"{errors}: {fixed!r} != {plain!r} for {text!r}")
                    self.assertEqual(fixed[1], errors)

    def test_streams_without_reconfigure_are_skipped(self):
        use_utf8_output([None, io.StringIO()])

    def test_import_leaves_stdout_alone(self):
        """**Validates: Requirements 3.8** (server.py imports ai, so importing must change nothing)"""
        # cp1252 stand-ins, so a switch to UTF-8 at import time would show.
        modes = ("strict", "backslashreplace")
        stand_ins = [io.TextIOWrapper(io.BytesIO(), encoding="cp1252", errors=e) for e in modes]
        saved = sys.stdout, sys.stderr
        sys.stdout, sys.stderr = stand_ins
        try:
            importlib.reload(ai)
        finally:
            sys.stdout, sys.stderr = saved
        for stream, errors in zip(stand_ins, modes):
            self.assertEqual((stream.encoding, stream.errors), ("cp1252", errors))
        real = sys.stdout.encoding, sys.stdout.errors
        importlib.reload(ai)
        self.assertEqual((sys.stdout.encoding, sys.stdout.errors), real)


if __name__ == "__main__":
    unittest.main()
