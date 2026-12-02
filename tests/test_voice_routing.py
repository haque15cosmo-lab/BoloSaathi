"""Test speech routing with a stub recognizer; no model download needed."""
import ast
import pathlib
import types
import unittest

source = pathlib.Path(__file__).resolve().parents[1] / "voice_server.py" / "app.py"
parsed = ast.parse(source.read_text(encoding="utf-8"))
names = {"LANGUAGE_PROMPTS", "AUTO_LANGUAGES", "AUTO_MIN_CONFIDENCE"}
nodes = [node for node in parsed.body
         if (isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id in names for t in node.targets))
         or (isinstance(node, ast.FunctionDef) and node.name == "recognize")]
namespace = {}
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(source), "exec"), namespace)

class RecognitionTests(unittest.TestCase):
    def run_case(self, selection, detected, transcript, probability=0.9):
        calls = []
        def transcribe(path, **kwargs):
            calls.append(kwargs)
            return iter([types.SimpleNamespace(text=transcript)]), types.SimpleNamespace(
                language=detected, language_probability=probability)
        namespace["model"] = types.SimpleNamespace(transcribe=transcribe)
        return namespace["recognize"]("sample.audio", selection), calls[0]

    def test_existing_modes(self):
        for code in ("en", "bn", "ur"):
            result, options = self.run_case(code, code, "sample")
            self.assertEqual(options, {"language": code, "task": "transcribe", "beam_size": 3, "vad_filter": True})
            self.assertEqual(result["text"], "sample")

    def test_hindi(self):
        result, options = self.run_case("hi", "hi", "मुझे चावल चाहिए")
        self.assertEqual(options["language"], "hi")
        self.assertEqual(options["task"], "transcribe")
        self.assertIn("initial_prompt", options)
        self.assertNotIn("warning", result)
        result, _ = self.run_case("hi", "hi", "I want rice")
        self.assertIn("warning", result)

    def test_hinglish(self):
        result, options = self.run_case("hinglish", "hi", "Rahul ko two packets milk de do")
        self.assertEqual(options["language"], "hi")
        self.assertEqual(result["requested_language"], "hinglish")
        self.assertEqual(result["text"], "Rahul ko two packets milk de do")

    def test_auto(self):
        result, options = self.run_case("auto", "bn", "চাল", 0.9)
        self.assertIsNone(options["language"])
        self.assertEqual(result["text"], "চাল")
        for lang, probability in [("ja", 0.9), ("hi", 0.4)]:
            result, _ = self.run_case("auto", lang, "unreliable", probability)
            self.assertEqual(result["text"], "")
            self.assertIn("warning", result)

if __name__ == "__main__":
    unittest.main()
