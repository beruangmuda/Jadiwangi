"""Public Expo SDK 58 manifest, Android development bundle, and protected-config regression checks."""
import json
import os
from pathlib import Path
import subprocess
from urllib.parse import urlsplit, urlunsplit

import pytest
import requests

ENV = dict(line.strip().split('=', 1) for line in Path('/app/frontend/.env').read_text().splitlines() if '=' in line)
BASE = ENV['EXPO_PACKAGER_PROXY_URL'].rstrip('/')
ARTIFACTS = Path('/app/test_reports/artifacts_iter32')
ARTIFACTS.mkdir(parents=True, exist_ok=True)


@pytest.fixture(scope='module')
def manifest():
    response = requests.get(BASE + '/', headers={'Expo-Platform': 'android', 'Accept': 'application/expo+json'}, timeout=90)
    assert response.status_code == 200, response.text[:1000]
    data = response.json()
    (ARTIFACTS / 'android_manifest.json').write_text(json.dumps(data, indent=2))
    return data


def test_android_manifest(manifest):
    assert manifest['runtimeVersion'] == 'exposdk:58.0.0'
    assert manifest['extra']['expoClient']['name'] == 'Jadiwangi App'
    assert manifest['launchAsset']['contentType'] == 'application/javascript'


def test_public_android_development_bundle(manifest):
    asset = urlsplit(manifest['launchAsset']['url'])
    public = urlsplit(BASE)
    url = urlunsplit((public.scheme, public.netloc, asset.path, asset.query, ''))
    response = requests.get(url, headers={'Expo-Platform': 'android'}, timeout=180)
    size = len(response.content)
    (ARTIFACTS / 'android_bundle_result.json').write_text(json.dumps({'url': url, 'status': response.status_code, 'bytes': size, 'content_type': response.headers.get('Content-Type'), 'prefix': response.text[:200]}, indent=2))
    assert response.status_code == 200, response.text[:1000]
    assert size > 1_000_000, response.text[:1000]
    assert 'javascript' in response.headers.get('Content-Type', '')
    assert '__BUNDLE_START_TIME__' in response.text or '__d(' in response.text
    assert 'Call retries were exceeded' not in response.text


def test_metro_config_unchanged():
    result = subprocess.run(['git', 'diff', 'HEAD', '--', 'frontend/metro.config.js'], cwd='/app', capture_output=True, text=True, check=True)
    assert result.stdout == ''


def test_doctor():
    result = subprocess.run(['npx', 'expo-doctor'], cwd='/app/frontend', capture_output=True, text=True, timeout=120)
    (ARTIFACTS / 'expo_doctor.txt').write_text(result.stdout + result.stderr)
    assert result.returncode == 0, result.stdout + result.stderr
    assert '20/20 checks passed' in result.stdout