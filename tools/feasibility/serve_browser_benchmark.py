"""Serve the Phase 0 worker benchmark and temporary Brotli candidate."""

from __future__ import annotations

import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    harness: Path
    fixtures: Path
    candidate: Path

    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0]
        if clean == "/candidate.bin":
            return str(self.candidate)
        if clean.startswith("/fixtures/"):
            name = Path(clean).name
            return str(self.fixtures / name)
        relative = clean.lstrip("/") or "index.html"
        return str(self.harness / relative)

    def end_headers(self) -> None:
        if self.path.split("?", 1)[0] == "/candidate.bin":
            self.send_header("Content-Encoding", "br")
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("candidate_brotli", type=Path)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not args.candidate_brotli.is_file():
        parser.error(f"not a file: {args.candidate_brotli}")
    root = Path(__file__).resolve().parents[2]
    Handler.harness = Path(__file__).with_name("browser-worker-benchmark")
    Handler.fixtures = root / "tests" / "fixtures"
    Handler.candidate = args.candidate_brotli.resolve()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"Serving benchmark on http://127.0.0.1:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
