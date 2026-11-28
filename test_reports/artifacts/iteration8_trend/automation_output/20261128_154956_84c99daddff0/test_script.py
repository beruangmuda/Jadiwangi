async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        async with page.expect_response(lambda r: r.url.endswith('/api/growth') and r.request.method == 'GET') as response_info:
            await page.get_by_test_id('portal-login-submit-button').click(force=True)
        data = await (await response_info.value).json()
        history = data['churn_history']
        zero = next(i for i, item in enumerate(history) if item['rate'] == 0 and item['base_customers'] > 0)
        high = next(i for i, item in enumerate(history) if item['rate'] == 100)
        chart = page.get_by_test_id('monthly-churn-chart')
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(800)
        dots = chart.locator('.recharts-line-dot')
        assert await dots.count() == 12
        await dots.nth(high).hover(force=True)
        await page.wait_for_timeout(200)
        tooltip = await chart.locator('.recharts-tooltip-wrapper').inner_text()
        assert '100%' in tooltip and '1 dari 1 pelanggan' in tooltip
        print('PASS: Real 100% churn plotted with 1 of 1 tooltip')
        high_y = float(await dots.nth(high).get_attribute('cy'))
        zero_y = float(await dots.nth(zero).get_attribute('cy'))
        assert high_y < zero_y
        await dots.nth(zero).hover(force=True)
        await page.wait_for_timeout(200)
        tooltip = await chart.locator('.recharts-tooltip-wrapper').inner_text()
        assert '0%' in tooltip and '0 dari 1 pelanggan' in tooltip
        print('PASS: Consecutive-month retained customer plotted at 0%; non-flat real trend visible')
        await page.screenshot(path='/app/test_reports/artifacts/iteration8_trend/automation_output/20261128_154956_84c99daddff0/iteration8_churn_real_trend.jpeg', type="jpeg", quality=40, full_page=False)
        async with page.expect_response(lambda r: r.url.endswith('/api/growth') and r.request.method == 'GET', timeout=40000) as polled:
            await page.wait_for_timeout(31000)
        assert (await polled.value).status == 200
        print('PASS: Automatic 30-second polling still works with churn chart')
    except Exception as e:
        print(f'FAIL: real trend verification: {e}')
