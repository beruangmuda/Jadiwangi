async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.get_by_test_id('portal-login-form').wait_for(state='visible')
        await page.screenshot(path='/app/test_reports/artifacts/iteration8_smoke/automation_output/20261128_154917_3e0b2a63ee5f/iteration8_portal.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS: Public frontend loads and login form visible')
    except Exception as e:
        print(f'FAIL: frontend load: {e}')
