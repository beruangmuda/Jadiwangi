async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        await page.get_by_test_id('portal-login-submit-button').click(force=True)
        await page.get_by_test_id('growth-panel').wait_for(state='visible')
        await page.wait_for_function("!document.querySelector('[data-testid=refresh-growth-button]').disabled")
        chart = page.get_by_test_id('monthly-churn-chart')
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(2200)
        svg = chart.locator('svg.recharts-surface').first
        box = await svg.bounding_box()
        points = await chart.locator('.recharts-line-dots circle').evaluate_all("els=>els.map(el=>({x:+el.getAttribute('cx'),y:+el.getAttribute('cy')}))")
        assert len(points) == 5, points
        assert all(0 <= p['x'] <= box['width'] and 0 <= p['y'] <= box['height'] for p in points), (box,points)
        assert points[0]['y'] > points[1]['y'] and points[2]['y'] < points[3]['y'] and points[3]['y'] > points[4]['y'], points
        path = await chart.locator('path.recharts-line-curve').get_attribute('d')
        assert path.count('M') == 2, path
        assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        print('PASS: Stable mobile chart: all 5 dots inside SVG, 2 disconnected segments, correct 0/100 trend:',points)
        await page.screenshot(path='/app/test_reports/artifacts/iteration9_mobile_final/automation_output/20261128_155230_592962e8a36e/iteration9_mixed_mobile_final.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as exc:
        print(f'FAIL: Stable mobile chart: {exc}')
