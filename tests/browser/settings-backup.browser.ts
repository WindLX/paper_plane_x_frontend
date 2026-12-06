import { expect, test } from '@playwright/test'

import type { BackupJob, BackupSettings } from '../../src/types/api'

test.use({ reducedMotion: 'reduce' })

for (const theme of ['light', 'dark']) {
  test(`configures, starts and downloads a WebDAV backup (${theme})`, async ({ page }) => {
    await page.setViewportSize(
      theme === 'light' ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    )
    await page.addInitScript((theme) => {
      localStorage.setItem('ppx-console-locale', 'en-US')
      localStorage.setItem('ppx-console-theme', theme)
    }, theme)

    let config: BackupSettings = { url: '', username: '', has_password: false }
    let job: BackupJob | null = null
    let busy = true
    let finish = false
    const filename = 'ppx-20261206T083000Z-7f32a9c1.tar.gz'
    const configWrites: unknown[] = []
    const jobFor = (phase: BackupJob['phase']): BackupJob => ({
      phase,
      filename,
      error: null,
      error_code: null,
    })

    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      let json: unknown = { items: [], total: 0 }
      if (path === '/api/v1/settings') {
        json = {
          providers: [],
          pdf_parser: {
            type: 'local_mineru',
            local: { base_url: 'https://parser.example', output_dir: './data/papers' },
            cloud: { has_api_key: false, base_url: 'https://mineru.net/api', ocr_mode: 'auto' },
          },
          data_process: {
            worker_count: 5,
            max_retries: 3,
            shutdown_timeout: 5,
            task_max_seconds: 600,
          },
          librarian: { top_tags_limit: 8 },
          pandoc: { pandoc_path: null, html_template: null, pdf_engine: null },
        }
      } else if (path === '/api/v1/settings/backup') {
        if (route.request().method() === 'PUT') {
          configWrites.push(route.request().postDataJSON())
          config = { url: 'https://dav.example/backups/', username: 'operator', has_password: true }
        }
        json = config
      } else if (path === '/api/v1/settings/backup/files') {
        json = {
          items: finish
            ? [{ name: filename, modified_at: '2026-12-06T08:30:00Z', size: 12_345_678 }]
            : [],
        }
      } else if (path === '/api/v1/settings/backup/run') {
        if (busy) {
          busy = false
          await route.fulfill({ status: 409, json: { detail: { message: 'busy' } } })
          return
        }
        job = jobFor('capturing')
        await route.fulfill({ status: 202, json: job })
        return
      } else if (path === '/api/v1/settings/backup/status') {
        json = finish ? jobFor('completed') : job
      } else if (path === `/api/v1/settings/backup/files/${filename}`) {
        await route.fulfill({
          body: 'archive fixture',
          contentType: 'application/gzip',
          headers: { 'Content-Disposition': `attachment; filename="${filename}"` },
        })
        return
      }
      await route.fulfill({ json })
    })
    await page.routeWebSocket('**/api/v1/**', (socket) => socket.close())
    await page.goto('/settings')

    const card = page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: 'WebDAV backup' }) })
    await card.getByLabel('WebDAV directory URL').fill('https://dav.example/backups/')
    await card.getByLabel('Username').fill('operator')
    await card.getByLabel('Password', { exact: true }).fill('test-password')
    await card.getByRole('button', { name: 'Save WebDAV settings' }).click()
    await expect(card).toContainText('No backup files yet.')
    expect(configWrites).toEqual([
      {
        url: 'https://dav.example/backups/',
        username: 'operator',
        password: 'test-password',
        concurrency: 3,
      },
    ])
    await expect(card.getByLabel('Password', { exact: true })).toHaveValue('')

    const start = card.getByRole('button', { name: 'Back up now' })
    await start.click()
    await expect(card.getByRole('alert')).toContainText('Try again shortly.')
    await start.click()
    await expect(card.getByRole('status')).toContainText('Capturing data')
    await expect(start).toBeDisabled()

    // Returning to Settings reconnects to the server-owned job.
    await page.reload()
    await expect(card.getByRole('status')).toContainText('Capturing data')
    finish = true
    await expect(card.getByRole('status')).toContainText('Backup completed.')
    const link = card.getByRole('link', { name: `Download ${filename}` })
    await expect(link).toBeVisible()
    await card.screenshot({ path: test.info().outputPath(`backup-${theme}.png`) })

    const downloaded = page.waitForEvent('download')
    await link.click()
    expect((await downloaded).suggestedFilename()).toBe(filename)
  })
}
