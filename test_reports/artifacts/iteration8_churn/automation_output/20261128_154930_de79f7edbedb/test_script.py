async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        async with page.expect_response(lambda r: r.url.endswith('/api/growth') and r.request.method == 'GET') as response_info:
            await page.get_by_test_id('portal-login-submit-button').click(force=True)
        response = await response_info.value
        data = await response.json()
        assert response.status == 200
        await page.get_by_test_id('monthly-churn-chart').wait_for(state='visible')
        assert await page.get_by_test_id('monthly-churn-heading').inner_text() == 'Churn rate pelanggan'
        assert await page.get_by_test_id('monthly-churn-description').inner_text() == 'Persentase pelanggan aktif bulan lalu yang tidak kembali bertransaksi pada bulan ini.'
        print('PASS: Manager login, live growth API, chart title and definition')
        for period in ['daily', 'weekly', 'monthly', 'yearly', 'ytd']:
            card = page.get_by_test_id(f'growth-{period}-card')
            assert await card.is_visible()
            expected = data[period]['current']
            assert f"{expected['new_customers']} pelanggan baru" in await card.inner_text()
            assert f"{expected['transaction_count']} transaksi" in await card.inner_text()
        print('PASS: All five growth cards visible with real API values')
        chart = page.get_by_test_id('monthly-churn-chart')
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(800)
        dots = chart.locator('.recharts-line-dot')
        print(f'INFO: API months={len(data["churn_history"])}; rendered dots={await dots.count()}')
        null_indices = [i for i, item in enumerate(data['churn_history']) if item['rate'] is None]
        if null_indices and await dots.count() == 12:
            index = null_indices[0]
            await dots.nth(index).hover(force=True)
            await page.wait_for_timeout(300)
            tooltip = chart.locator('.recharts-tooltip-wrapper')
            print('OBSERVED empty-base tooltip:', await tooltip.inner_text())
            print('FAIL: API null rate rendered as 0% numeric point for zero-base month')
        await page.screenshot(path='/app/test_reports/artifacts/iteration8_churn/automation_output/20261128_154930_de79f7edbedb/iteration8_churn_desktop.jpeg', type="jpeg", quality=40, full_page=False)
        async with page.expect_response(lambda r: r.url.endswith('/api/growth') and r.request.method == 'GET') as refreshed:
            await page.get_by_test_id('refresh-growth-button').click(force=True)
        assert (await refreshed.value).status == 200
        await page.get_by_test_id('refresh-growth-button').wait_for(state='visible')
        print('PASS: Manual refresh requests real growth API successfully')
        await page.set_viewport_size({"width": 390, "height": 844})
        await chart.scroll_into_view_if_needed()
        await page.wait_for_timeout(500)
        assert await chart.is_visible()
        assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        for period in ['daily', 'weekly', 'monthly', 'yearly', 'ytd']:
            box = await page.get_by_test_id(f'growth-{period}-card').bounding_box()
            assert box['x'] >= 0 and box['x'] + box['width'] <= 391
        await page.screenshot(path='/app/test_reports/artifacts/iteration8_churn/automation_output/20261128_154930_de79f7edbedb/iteration8_churn_mobile.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS: Mobile chart and five cards fit viewport, no horizontal page overflow')
        error_text = await page.evaluate("""() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }""")
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL: UI verification: {e}')
