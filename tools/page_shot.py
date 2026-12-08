#!/usr/bin/env python3
"""Takes a picture of one of the project's pages, without opening a window.

    python tools/page_shot.py index.html out.png
    python tools/page_shot.py tools/stage-check.html out.png --size 1600x1000 --wait 3000

The page is served by a temporary local server and opened in headless Chrome,
which saves what it shows after `--wait` thousandths of a second of page time.
The page is as it is when first opened: nothing is clicked.
"""
import argparse
import os
import subprocess
import sys
import tempfile
import threading

from run_tests import find_browser, remove_folder
from serve import Handler, make_server


class QuietHandler(Handler):
    def log_message(self, format, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description='Takes a picture of a page in headless Chrome.')
    parser.add_argument('page', help='the page, as a path inside the project, for example index.html')
    parser.add_argument('out', help='where to save the PNG file')
    parser.add_argument('--size', default='1600x1000', help='window size as WIDTHxHEIGHT')
    parser.add_argument('--wait', type=int, default=2000, help='page time to let pass first, in thousandths of a second')
    parser.add_argument('--browser', default='', help='path to chrome.exe, if it is not found by itself')
    args = parser.parse_args()

    browser = find_browser(args.browser)
    if not browser:
        print('Could not find Chrome or Edge. Pass its location with --browser.')
        return 2
    try:
        width, height = (int(part) for part in args.size.lower().split('x'))
    except ValueError:
        print('The size must look like 1600x1000.')
        return 2

    out = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if os.path.exists(out):
        os.remove(out)

    server = make_server(0, QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_address[1]}/{args.page.lstrip("/")}'

    profile = tempfile.mkdtemp(prefix='music-fun-shot-')
    try:
        subprocess.run([
            browser, '--headless=new', '--user-data-dir=' + profile,
            '--no-first-run', '--no-default-browser-check', '--disable-extensions',
            '--disable-background-networking', '--disable-component-update', '--disable-sync',
            '--mute-audio', '--hide-scrollbars',
            f'--window-size={width},{height}', f'--virtual-time-budget={args.wait}',
            '--screenshot=' + out, url,
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    except subprocess.TimeoutExpired:
        print('Chrome did not finish within 90 seconds.')
        return 2
    finally:
        server.shutdown()
        remove_folder(profile)

    if not os.path.exists(out):
        print('No picture was saved. Is the page path right? ' + args.page)
        return 2
    print('Saved ' + out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
