"""C1 · envoltorio Python del exportador CDP + verificación del ZIP."""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from .common import PipelineError, new_run_dir
from .verify_zip import verify

ROOT = Path(__file__).resolve().parents[2]
CHROME = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
NODE_JS = Path(__file__).with_name('chrome_export.js')


def export(project: Path, *, output: Path | None = None, base_zip: Path | None = None,
           expected_track: str | None = None, timeout_ms: int = 900000,
           chrome: Path = CHROME, node: str = 'node') -> dict:
    output = Path(output) if output is not None else new_run_dir('export', prefix='run')
    output.mkdir(parents=True, exist_ok=True)
    # El exportador Node lee claves camelCase (outputDir/timeoutMs/expectName).
    cmd = [node, str(NODE_JS), '--project', str(Path(project).resolve()),
           '--outputDir', str(output.resolve()), '--chrome', str(chrome),
           '--timeoutMs', str(timeout_ms)]
    if expected_track:
        cmd += ['--expectName', expected_track + '.zip']
    cp = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace',
                        cwd=str(ROOT), timeout=(timeout_ms / 1000) + 120)
    if cp.returncode != 0:
        raise PipelineError(f'Exportación CDP falló (rc={cp.returncode}):\n{cp.stdout}\n{cp.stderr}')
    result = json.loads((output / 'cdp_export.json').read_text(encoding='utf-8'))
    if not result.get('ok'):
        raise PipelineError('cdp_export.json no indica éxito')
    zip_path = Path(result['zip'])
    check = verify(zip_path, expected_track=expected_track, base_zip=base_zip,
                   run_dir=output)
    result['verification'] = check
    (output / 'export_result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n',
                                               encoding='utf-8')
    if not check['ok']:
        raise PipelineError('ZIP no pasó la verificación: ' + '; '.join(check['reasons']))
    return result


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='C1 exportación real con Chrome headless')
    ap.add_argument('--project', type=Path, required=True)
    ap.add_argument('--output', type=Path)
    ap.add_argument('--base-zip', type=Path)
    ap.add_argument('--expected-track')
    ap.add_argument('--timeout-ms', type=int, default=900000)
    ns = ap.parse_args(argv)
    try:
        r = export(ns.project, output=ns.output, base_zip=ns.base_zip,
                   expected_track=ns.expected_track, timeout_ms=ns.timeout_ms)
        print(json.dumps({'ok': True, 'zip': r['zip'], 'size': r['size'],
                          'verification': r['verification']['ok']}, ensure_ascii=False))
        return 0
    except (PipelineError, subprocess.TimeoutExpired) as e:
        print(str(e), file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
