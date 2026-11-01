async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":375,"height":667})
        await page.get_by_test_id('login-username').wait_for(state='visible', timeout=60000)
        assert '/login' in page.url
        print('PASS fresh protected order-baru redirects to login', page.url)
        await page.screenshot(path='/app/test_reports/artifacts_iter32/automation_output/20261101_033229_3dbaf6ec6e88/fresh_login.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL preview/auth redirect:',str(e))
        print((await page.locator('body').inner_text())[:3000])
    error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
    print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
