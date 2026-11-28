async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":1920,"height":1080})
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        await page.get_by_test_id('portal-login-submit-button').click(force=True)
        await page.get_by_test_id('growth-panel').wait_for(state='visible')
        await page.wait_for_function("!document.querySelector('[data-testid=refresh-growth-button]').disabled")
        async with page.expect_response(lambda r: '/api/growth' in r.url and r.request.method == 'GET') as pending:
            await page.get_by_test_id('refresh-growth-button').click(force=True)
        response = await pending.value
        assert response.status == 200
        data = await response.json()
        rates = [p['rate'] for p in data['churn_history']]
        assert rates == [None,None,None,None,0.0,100.0,None,None,None,100.0,0.0,100.0], rates
        print('PASS: Manual refresh real API yields null gaps and genuine 0/100 series:', rates)
        chart = page.get_by_test_id('monthly-churn-chart')
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(2000)
        circles = chart.locator('.recharts-line-dots circle')
        assert await circles.count() == 5, await circles.count()
        points = await circles.evaluate_all("els=>els.map(el=>({x:+el.getAttribute('cx'),y:+el.getAttribute('cy')}))")
        path = await chart.locator('path.recharts-line-curve').get_attribute('d')
        assert path.count('M') == 2, path
        assert points[0]['y'] > points[1]['y'] and points[2]['y'] < points[3]['y'] and points[3]['y'] > points[4]['y'], points
        print('PASS: Exactly 5 genuine numeric dots, 2 disconnected line segments, correct rising/falling trend:', points)
        for period in ['daily','weekly','monthly','yearly','ytd']:
            card = page.get_by_test_id('growth-'+period+'-card')
            values = data[period]['current']
            text = await card.inner_text()
            assert str(values['new_customers'])+' pelanggan baru' in text, text
            assert str(values['returning_customers'])+' kembali' in text, text
            assert str(values['transaction_count'])+' transaksi' in text, text
            revenue_text = await page.evaluate('(v)=>"Rp"+Number(v).toLocaleString("id-ID")', values['revenue'])
            assert revenue_text in text, text
        print('PASS: All five growth cards match real API counts and revenue')
        svg = chart.locator('svg.recharts-surface').first
        box = await svg.bounding_box()
        for index, expected in [(2,'100%'),(3,'0%')]:
            await page.mouse.move(box['x']+points[index]['x'], box['y']+110)
            await page.wait_for_timeout(350)
            tooltip = page.get_by_test_id('churn-chart-tooltip')
            assert await tooltip.is_visible(), f'Tooltip unavailable for {expected}'
            text = await tooltip.inner_text()
            assert expected in text and 'dari 1 pelanggan' in text, text
            print('PASS: Genuine numeric tooltip:', text)
        step = points[1]['x']-points[0]['x']
        await page.mouse.move(box['x']+points[1]['x']+step, box['y']+110)
        await page.wait_for_timeout(350)
        tooltip = page.get_by_test_id('churn-chart-tooltip')
        if await tooltip.is_visible():
            text = await tooltip.inner_text()
            assert 'Belum ada basis pelanggan' in text and '0%' not in text, text
            print('PASS: Null-month tooltip explicitly unavailable')
        else:
            print('INFO: Null month has no tooltip; no false 0% displayed (unavailable label not activatable)')
        await page.screenshot(path='/app/test_reports/artifacts/iteration9_mixed/automation_output/20261128_155215_909044f3b477/iteration9_mixed_desktop.jpeg', type="jpeg", quality=40, full_page=False)
        await page.set_viewport_size({"width":390,"height":844})
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(400)
        assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert await circles.count() == 5
        path = await chart.locator('path.recharts-line-curve').get_attribute('d')
        assert path.count('M') == 2, path
        box = await chart.bounding_box()
        assert box['x'] >= 0 and box['x']+box['width'] <= 390
        for period in ['daily','weekly','monthly','yearly','ytd']:
            card = page.get_by_test_id('growth-'+period+'-card')
            b = await card.bounding_box()
            assert b['width'] > 200 and b['x'] >= 0 and b['x']+b['width'] <= 390
        print('PASS: Mobile chart preserves 5 points and 2 segments; five cards remain within viewport')
        await page.screenshot(path='/app/test_reports/artifacts/iteration9_mixed/automation_output/20261128_155215_909044f3b477/iteration9_mixed_mobile.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as exc:
        print(f'FAIL: Mixed-history check: {exc}')
