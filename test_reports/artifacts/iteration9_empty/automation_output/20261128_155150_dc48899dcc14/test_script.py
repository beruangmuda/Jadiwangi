async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        await page.get_by_test_id('portal-login-submit-button').click(force=True)
        await page.get_by_test_id('growth-panel').wait_for(state='visible')
        await page.wait_for_function("!document.querySelector('[data-testid=refresh-growth-button]').disabled")
        result = await page.evaluate("""async () => (await fetch(new URL('/api/growth', location.origin), {headers: {Authorization: 'Bearer '+localStorage.getItem('jadiwangi_token')}})).json()""")
        assert all(item['rate'] is None and item['base_customers'] == 0 for item in result['churn_history']), result['churn_history']
        print('PASS: Real API empty history returns 12 null rates')
        chart = page.get_by_test_id('monthly-churn-chart')
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(1800)
        assert await chart.locator('.recharts-line-dots circle').count() == 0
        assert await chart.locator('path.recharts-line-curve').count() == 0
        print('PASS: All-null chart has no fabricated zero dots or line')
        box = await chart.locator('.recharts-wrapper').bounding_box()
        await page.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await page.wait_for_timeout(300)
        tooltip = page.get_by_test_id('churn-chart-tooltip')
        print('INFO: Empty-month tooltip visible:', await tooltip.is_visible())
        if await tooltip.is_visible():
            text = await tooltip.inner_text()
            assert 'Belum ada basis pelanggan' in text and '0%' not in text, text
            print('PASS: Empty-month tooltip explicitly unavailable')
        for period in ['daily','weekly','monthly','yearly','ytd']:
            text = await page.get_by_test_id('growth-'+period+'-card').inner_text()
            assert '0 pelanggan baru' in text and '0 kembali' in text and '0 transaksi' in text and 'Rp0' in text
        print('PASS: Five growth cards show real empty-history metrics')
        await page.screenshot(path='/app/test_reports/artifacts/iteration9_empty/automation_output/20261128_155150_dc48899dcc14/iteration9_empty_desktop.jpeg', type="jpeg", quality=40, full_page=False)
        await page.set_viewport_size({"width":390,"height":844})
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(300)
        assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert await chart.locator('.recharts-line-dots circle').count() == 0
        await page.screenshot(path='/app/test_reports/artifacts/iteration9_empty/automation_output/20261128_155150_dc48899dcc14/iteration9_empty_mobile.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS: Empty chart mobile layout intact without page overflow')
        error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as exc:
        print(f'FAIL: Empty-history check: {exc}')
