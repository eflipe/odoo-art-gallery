import logging
import time

import requests

from odoo import api, fields, models

from .artwork import API_HEADERS

_logger = logging.getLogger(__name__)

API_URL = 'https://api.artic.edu/api/v1/artworks/search'
PAGE_SIZE = 100
MAX_PAGE = 10  # the search API only exposes the first 1,000 results
RUN_BUDGET = 60  # seconds of work per cron run, well under the 120s real-time limit


class ImportJob(models.Model):
    _name = 'art_gallery.import_job'
    _description = 'Artwork Import Job'
    _order = 'id desc'

    name = fields.Char(compute='_compute_name')
    year_from = fields.Integer(string='From Year')
    year_to = fields.Integer(string='To Year')
    limit = fields.Integer(string='Requested Artworks', required=True)
    department_external_id = fields.Char(string='Department API ID')
    has_year_from = fields.Boolean()
    has_year_to = fields.Boolean()
    state = fields.Selection(
        [
            ('pending', 'Pending'),
            ('running', 'Running'),
            ('done', 'Done'),
            ('failed', 'Failed'),
        ],
        default='pending',
        required=True,
    )
    next_page = fields.Integer(default=1)
    fetched_count = fields.Integer(string='Fetched')
    created_count = fields.Integer(string='Created')
    error_message = fields.Text()

    @api.depends('create_date', 'year_from', 'year_to')
    def _compute_name(self):
        for job in self:
            job.name = f'Import #{job.id} ({job.year_from or "…"} - {job.year_to or "…"})'

    @api.model
    def _trigger_cron(self):
        self.env.ref('art_gallery.ir_cron_import_jobs').sudo()._trigger()

    def action_retry(self):
        self.filtered(lambda j: j.state == 'failed').write({
            'state': 'pending',
            'error_message': False,
        })
        self._trigger_cron()

    @api.model
    def _cron_process_jobs(self):
        """Run one queued import and arrange a continuation when necessary.

        The cron processes only the oldest pending/running job so multiple jobs
        cannot compete for Odoo workers or the API rate limit. ``_process`` gets
        a fixed execution budget; if this job or another open job still has work,
        the cron is triggered again after this transaction is committed.

        Unexpected exceptions are converted into a failed job so the cron can
        continue processing future jobs. The user can inspect ``error_message``
        and retry the job from its form.
        """
        open_domain = [('state', 'in', ('pending', 'running'))]
        job = self.search(open_domain, order='id', limit=1)
        if not job:
            return
        try:
            # monotonic() never moves backwards because of clock adjustments,
            # making it suitable for an execution deadline.
            job._process(time.monotonic() + RUN_BUDGET)
        except Exception as exc:
            _logger.exception('Import job %s failed', job.id)
            # Discard the failed transaction before persisting the job's error.
            self.env.cr.rollback()
            self.browse(job.id).write({'state': 'failed', 'error_message': str(exc)})
        self.env.cr.commit()
        if self.search_count(open_domain):
            self._trigger_cron()

    def _fetch_page(self):
        params = {
            'fields': (
                'id,title,artist_title,artist_display,image_id,date_start,'
                'medium_display,dimensions,department_id,department_title,'
                'place_of_origin,is_public_domain'
            ),
            'page': self.next_page,
            'limit': PAGE_SIZE,  # constant size so that page numbers map to fixed offsets
        }
        if self.has_year_from:
            params['query[range][date_start][gte]'] = self.year_from
        if self.has_year_to:
            params['query[range][date_start][lte]'] = self.year_to
        if self.department_external_id:
            params['query[term][department_id]'] = self.department_external_id
        response = requests.get(API_URL, params=params, headers=API_HEADERS, timeout=15)
        response.raise_for_status()
        return response.json().get('data', [])

    def _process(self, deadline):
        """Advance one import job until completion or until its deadline.

        Each iteration downloads and processes one API page. Progress is stored
        on the job only after the entire page has been processed, so a page
        interrupted by the deadline is requested again on the next cron run.
        ``external_id`` makes that retry safe: artworks already committed from
        the partial page are skipped.

        A normal termination occurs when the requested limit is reached, the
        API returns no/partial page, or the API's tenth-page ceiling is reached.
        API request errors mark the job as failed; other unexpected exceptions
        are handled by ``_cron_process_jobs``.
        """
        self.ensure_one()
        self.state = 'running'
        artwork = self.env['art_gallery.artwork']
        while self.state == 'running':
            if time.monotonic() > deadline:
                break
            if self.fetched_count >= self.limit or self.next_page > MAX_PAGE:
                self.state = 'done'
                break

            try:
                page_items = self._fetch_page()
            except requests.exceptions.RequestException as exc:
                _logger.error('Import job %s: API request failed: %s', self.id, exc)
                self.write({'state': 'failed', 'error_message': str(exc)})
                break
            time.sleep(1)  # API rate limit: 60 requests/minute

            items = page_items[:self.limit - self.fetched_count]
            if not items:
                self.state = 'done'
                break

            created, completed = artwork._import_items(items, deadline)
            if not completed:
                # Keep next_page/fetched_count unchanged. On retry, external_id
                # prevents duplicates among the artworks already committed.
                self.created_count += created
                break
            self.write({
                'created_count': self.created_count + created,
                'fetched_count': self.fetched_count + len(items),
                'next_page': self.next_page + 1,
            })
            if len(page_items) < PAGE_SIZE:
                self.state = 'done'
            self.env.cr.commit()
        self.env.cr.commit()
