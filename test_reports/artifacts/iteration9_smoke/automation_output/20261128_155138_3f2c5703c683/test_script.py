async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.get_by_test_id('portal-heading').wait_for(state='visible')
        print('PASS: Public frontend loads')
        await page.screenshot(path='/app/test_reports/artifacts/iteration9_smoke/automation_output/20261128_155138_3f2c5703c683/iteration9_smoke.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as exc:
        print(f'FAIL: Frontend smoke: {exc}')
