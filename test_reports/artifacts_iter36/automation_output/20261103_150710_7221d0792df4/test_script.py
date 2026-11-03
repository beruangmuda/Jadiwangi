async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":375,"height":667})
        await page.wait_for_selector('[data-testid="login-submit"]', timeout=60000)
        print('PASS public mobile preview loads login')
        await page.screenshot(path='/app/test_reports/artifacts_iter36/automation_output/20261103_150710_7221d0792df4/login.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL preview: {e}')
