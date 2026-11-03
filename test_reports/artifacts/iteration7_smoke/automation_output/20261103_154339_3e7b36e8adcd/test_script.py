async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":1920,"height":1080})
        await page.wait_for_selector('[data-testid="portal-email-input"]', timeout=15000)
        print('PASS: portal loaded')
        await page.screenshot(path='/app/test_reports/artifacts/iteration7_smoke/automation_output/20261103_154339_3e7b36e8adcd/iteration7_portal.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL: portal smoke: {e}')
