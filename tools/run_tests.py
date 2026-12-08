#!/usr/bin/env python3
"""Runs the browser tests without opening a window, and prints the result.

Nothing to install: a small local server hands the test page to Chrome running
headless, and the page posts its results back when it is done.

    python tools/run_tests.py                 every test file in tests/unit/
    python tools/run_tests.py --only sound    only files with "sound" in their name
    python tools/run_tests.py --shots DIR     also save the pictures that tests take, as PNG files in DIR
    python tools/run_tests.py --verbose       list every test, not only the failures

The exit code is 0 when everything passed, 1 when a test failed, and 2 when
the tests could not be run at all.
"""
import argparse
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import quote

from serve import Handler, make_server

SHOT_NAME = re.compile(r'^[a-z0-9][a-z0-9-]{0,60}\.png$')
MAX_BODY = 40 * 1024 * 1024


class Run:
    """What one test run shares with the server."""

    def __init__(self, shots):
        self.token = secrets.token_urlsafe(16)
        self.shots = shots
        self.saved = []
        self.report = None
        self.done = threading.Event()


class TestHandler(Handler):
    def log_message(self, format, *args):
        pass

    def do_POST(self):
        run = self.server.run
        try:
            length = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            length = 0
        if not 0 < length <= MAX_BODY:
            return self.answer(413)
        body = self.rfile.read(length)
        parts = self.path.split('?')[0].strip('/').split('/')
        if len(parts) < 2 or parts[1] != run.token:
            return self.answer(404)
        if parts[0] == '__report' and len(parts) == 2:
            try:
                run.report = json.loads(body.decode('utf-8'))
            except ValueError:
                return self.answer(400)
            run.done.set()
            return self.answer(204)
        if parts[0] == '__shot' and len(parts) == 3 and run.shots and SHOT_NAME.match(parts[2]):
            (run.shots / parts[2]).write_bytes(body)
            run.saved.append(parts[2])
            return self.answer(204)
        return self.answer(404)

    def answer(self, code):
        self.send_response(code)
        self.send_header('Content-Length', '0')
        self.end_headers()


def find_browser(explicit):
    """The first Chrome-like browser found on this computer, or None."""
    candidates = [explicit, os.environ.get('CHROME_PATH')]
    for base in ('PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'):
        folder = os.environ.get(base)
        if folder:
            candidates.append(os.path.join(folder, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    for base in ('PROGRAMFILES(X86)', 'PROGRAMFILES'):
        folder = os.environ.get(base)
        if folder:
            candidates.append(os.path.join(folder, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    candidates.append('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    for name in ('google-chrome', 'chromium', 'chromium-browser', 'chrome'):
        candidates.append(shutil.which(name))
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return None


def stop_browser(process):
    if process.poll() is None:
        if os.name == 'nt':
            # Chrome starts helper processes; /T takes them down with it.
            subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()


def remove_folder(path):
    # Chrome lets go of its files a moment after it exits.
    for _ in range(20):
        shutil.rmtree(path, ignore_errors=True)
        if not os.path.exists(path):
            return
        time.sleep(0.25)


def print_report(report, verbose):
    results = report.get('results') or []
    problems = report.get('problems') or []
    by_file = {}
    for result in results:
        by_file.setdefault(result.get('file', '?'), []).append(result)
    for name, entries in by_file.items():
        failed = [entry for entry in entries if not entry.get('ok')]
        passed = len(entries) - len(failed)
        line = f'tests/unit/{name}: {passed} passed'
        if failed:
            line += f', {len(failed)} FAILED'
        print(line)
        for entry in entries:
            if entry.get('ok'):
                if verbose:
                    print(f"  ok    {entry.get('name')} ({entry.get('ms', 0)} ms)")
                continue
            print(f"  FAIL  {entry.get('name')}")
            for text in str(entry.get('error') or 'no details').splitlines():
                print(f'        {text}')
    for problem in problems:
        print(f'PROBLEM: {problem}')
    failures = sum(1 for result in results if not result.get('ok'))
    if not results and not problems:
        print('No tests ran.')
        return 2
    if failures or problems:
        print(f'{failures} of {len(results)} tests failed.' if failures else 'The tests passed, but see the problems above.')
        return 1
    print(f'All {len(results)} tests passed.')
    return 0


def main():
    parser = argparse.ArgumentParser(description='Runs the browser tests in headless Chrome.')
    parser.add_argument('--only', default='', help='run only the test files whose name contains this')
    parser.add_argument('--shots', default='', help='folder to save the pictures that tests take')
    parser.add_argument('--browser', default='', help='path to chrome.exe, if it is not found by itself')
    parser.add_argument('--timeout', type=float, default=180, help='seconds to wait for the tests to finish')
    parser.add_argument('--verbose', action='store_true', help='list every test, not only the failures')
    args = parser.parse_args()

    browser = find_browser(args.browser)
    if not browser:
        print('Could not find Chrome or Edge. Pass its location with --browser.')
        return 2

    shots = None
    if args.shots:
        shots = Path(os.path.abspath(args.shots))
        shots.mkdir(parents=True, exist_ok=True)

    run = Run(shots)
    server = make_server(0, TestHandler)
    server.run = run
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    url = f'http://127.0.0.1:{port}/tests/index.html?report={run.token}'
    if shots:
        url += '&shots=1'
    if args.only:
        url += '&only=' + quote(args.only)

    profile = tempfile.mkdtemp(prefix='music-fun-tests-')
    process = subprocess.Popen([
        browser, '--headless=new', '--user-data-dir=' + profile,
        '--no-first-run', '--no-default-browser-check', '--disable-extensions',
        '--disable-background-networking', '--disable-component-update', '--disable-sync',
        '--mute-audio', '--autoplay-policy=no-user-gesture-required',
        '--window-size=1400,1000', url,
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    started = time.time()
    try:
        finished = run.done.wait(args.timeout)
    finally:
        stop_browser(process)
        server.shutdown()
        remove_folder(profile)

    if not finished:
        print(f'The test page did not report back within {args.timeout:g} seconds.')
        print('Open http://127.0.0.1:8000/tests/ in a browser to see what it is doing.')
        return 2

    code = print_report(run.report, args.verbose)
    if run.saved:
        print(f"{len(run.saved)} picture{'' if len(run.saved) == 1 else 's'} saved in {shots}")
    print(f'({time.time() - started:.1f} s)')
    return code


if __name__ == '__main__':
    sys.exit(main())
