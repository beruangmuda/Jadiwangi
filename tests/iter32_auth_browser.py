"""Reusable mobile-web auth regression; credentials and preview URL come from workspace files."""
import asyncio
import re
from pathlib import Path
from playwright.async_api import async_playwright


async def run(page, base, accounts):
    await page.set_viewport_size({'width': 375, 'height': 667})
    for route in ['/order-baru', '/manage/pegawai', '/proses/TEST_missing', '/timbang/TEST_missing', '/order-detail/TEST_missing', '/bayar', '/setelan']:
        try:
            await page.goto(base + route)
            await page.get_by_test_id('login-username').wait_for(state='visible', timeout=30000)
            assert '/login' in page.url
            print('PASS fresh protected route', route)
        except Exception as exc:
            print('FAIL fresh protected route', route, exc)
    for role, username, password, dashboard in accounts:
        try:
            await page.get_by_test_id('login-username').fill(username)
            await page.get_by_test_id('login-password').fill(password)
            await page.get_by_test_id('login-submit').click(force=True)
            await page.get_by_test_id(dashboard).wait_for(state='visible', timeout=30000)
            print('PASS role login', role)
            await page.reload()
            await page.get_by_test_id(dashboard).wait_for(state='visible', timeout=30000)
            print('PASS session hydration', role)
            if role == 'owner':
                await page.get_by_test_id('fab-buat-order').click(force=True)
                await page.wait_for_url('**/order-baru', timeout=15000)
                await page.get_by_test_id('close-order').wait_for(state='visible', timeout=15000)
                print('PASS Owner Buat Order')
                await page.get_by_test_id('close-order').click(force=True)
                await page.get_by_test_id(dashboard).wait_for(state='visible', timeout=15000)
            else:
                await page.goto(base + '/manage/pegawai')
                await page.get_by_test_id(dashboard).wait_for(state='visible', timeout=15000)
                assert '/manage/pegawai' not in page.url
                print('PASS role mismatch', role)
            if role in ['owner', 'pegawai']:
                button, target = ('today-customers', '/hari-ini') if role == 'owner' else ('employee-topup', '/manage/topup')
                await page.get_by_test_id(button).wait_for(state='visible', timeout=30000)
                await page.get_by_test_id(button).click(force=True)
                await page.wait_for_timeout(1500)
                print('PASS dashboard link' if target in page.url else 'FAIL dashboard link blocked', role, button, page.url)
            if role == 'owner':
                await page.goto(base + '/setelan')
            await page.get_by_test_id('logout-btn').scroll_into_view_if_needed()
            await page.get_by_test_id('logout-btn').click(force=True)
            await page.get_by_test_id('login-username').wait_for(state='visible', timeout=15000)
            assert await page.evaluate("localStorage.getItem('jw_session_v1')") is None
            print('PASS logout session removed', role)
            await page.go_back()
            await page.get_by_test_id('login-username').wait_for(state='visible', timeout=15000)
            assert '/login' in page.url
            print('PASS logout back blocked', role)
            await page.goto(base + '/order-baru')
            await page.get_by_test_id('login-username').wait_for(state='visible', timeout=15000)
            assert '/login' in page.url
            print('PASS logout direct protected navigation blocked', role)
        except Exception as exc:
            print('FAIL role flow', role, exc, page.url)
            break
    error_text = await page.evaluate("""() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(', ');
    }""")
    print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')


async def main():
    env = dict(line.split('=', 1) for line in Path('/app/frontend/.env').read_text().splitlines() if '=' in line)
    credentials = Path('/app/memory/test_credentials.md').read_text()
    owner = credentials.split('## Owner')[1].split('## Pegawai')[0]
    owner_user = re.search(r'Username: `([^`]+)`', owner).group(1)
    owner_password = re.search(r'Password: `([^`]+)`', owner).group(1)
    employee = credentials.split('## Pegawai')[1].split('## Pelanggan')[0]
    customer = credentials.split('## Pelanggan')[1].split('## Catatan')[0]
    employee_user, employee_password = re.search(r'Username `([^`]+)`.*Kata Sandi `([^`]+)`', employee).groups()
    customer_user, customer_password = re.search(r'Username/No. HP `([^`]+)`.*Kata Sandi `([^`]+)`', customer).groups()
    accounts = [('pelanggan', customer_user, customer_password, 'coin-balance'), ('pegawai', employee_user, employee_password, 'btn-terima-order'), ('owner', owner_user, owner_password, 'fab-buat-order')]
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, args=['--no-sandbox'])
        page = await browser.new_page()
        await run(page, env['EXPO_PACKAGER_PROXY_URL'].rstrip('/'), accounts)
        await browser.close()


if __name__ == '__main__':
    asyncio.run(main())