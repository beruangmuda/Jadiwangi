async def run_test(page, output_dir, page_url):
    await page.set_viewport_size({"width":1920,"height":1080})
    try:
        await page.get_by_test_id('portal-login-email-input').wait_for(timeout=15000)
        print('PASS frontend loads and login controls visible')
        await page.screenshot(path='/app/test_reports/artifacts/automation_output/20261103_153923_c010b702dea2/iteration6_portal.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL frontend load: {e}')
