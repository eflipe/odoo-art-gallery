import base64
import logging
import time

import requests

from odoo import api, fields, models
from odoo.exceptions import ValidationError

_logger = logging.getLogger(__name__)

API_HEADERS = {
    'AIC-User-Agent': 'ArtGalleryOdooModule (tu-email@ejemplo.com)',
}

class Artwork(models.Model):
    _name = 'art_gallery.artwork'
    _description = 'Artwork'

    name = fields.Char(string='Title', required=True)
    artist_id = fields.Many2one(
        'art_gallery.artist',
        string='Artist Entity',
        ondelete='restrict',
    )
    artist_name = fields.Char(string='Artist')
    artist_display = fields.Char(string='Artist Details')
    description = fields.Text(string='Description')
    external_id = fields.Char(string='External ID', index=True)
    image = fields.Binary(string='Image', attachment=True)
    image_url = fields.Char(string='Image URL')
    year = fields.Integer(string='Year')
    medium_display = fields.Char(string='Medium')
    dimensions = fields.Char(string='Dimensions')
    department = fields.Char(string='Department')
    place_of_origin = fields.Char(string='Place of Origin')
    is_public_domain = fields.Boolean(string='Public Domain')

    # Nueva sintaxis para Odoo 19
    _external_id_unique = models.Constraint(
        'UNIQUE(external_id)',
        'This artwork has already been imported.',
    )

    def action_import_artworks(self, year_from=None, year_to=None, limit=10, department_id=None):
        """Queue an import job; a cron fetches and stores the artworks in batches.

        department_id is the API department id (art_gallery.department.external_id).
        """
        self.env['art_gallery.import_job'].create({
            'year_from': year_from,
            'year_to': year_to,
            'has_year_from': year_from is not None,
            'has_year_to': year_to is not None,
            'limit': limit,
            'department_external_id': department_id or False,
        })._trigger_cron()
        return {
            'type': 'ir.actions.client',
            'tag': 'display_notification',
            'params': {
                'title': 'Import queued',
                'message': 'The import runs in the background. Follow it in Import Jobs.',
                'type': 'success',
                'next': {'type': 'ir.actions.act_window_close'},
            },
        }

    def _import_items(self, items, deadline=None):
        """Create artworks and related records from Art Institute API items.

        Existing artworks are recognized by ``external_id`` and skipped, which
        also makes interrupted page imports safe to retry. Each new artwork may
        create its missing artist, department, and partner, and may download its
        image. Image failures do not fail the artwork: it is created without an
        image and the problem is logged.

        ``deadline`` is an absolute value from ``time.monotonic()``. When it is
        reached, the method returns immediately. The caller then keeps the
        current page for the next cron run.

        :param items: iterable of dictionaries from the API's ``data`` field
        :param deadline: optional monotonic deadline in seconds
        :return: ``(created_count, completed)``; ``completed`` is false when the
            deadline interrupted the item list
        """
        headers = API_HEADERS
        created_count = 0
        commit_every = 25

        for item in items:
            # Check between artworks because one image request can itself take
            # several seconds and there is no clean interruption point inside it.
            if deadline and time.monotonic() > deadline:
                return created_count, False
            external_id = str(item.get('id'))
            if self.search_count([('external_id', '=', external_id)]):
                continue

            title = item.get('title') or 'Untitled'
            artist_title = item.get('artist_title') or 'Unknown'
            artist_display = item.get('artist_display') or ''
            image_id = item.get('image_id')
            year = item.get('date_start')
            medium_display = item.get('medium_display') or False
            dimensions = item.get('dimensions') or False
            department = item.get('department_title') or False
            api_department_id = item.get('department_id')
            if api_department_id and department:
                department_model = self.env['art_gallery.department']
                api_department_id = str(api_department_id)
                if not department_model.search_count([('external_id', '=', api_department_id)]):
                    department_model.create({
                        'name': department,
                        'external_id': api_department_id,
                    })
            place_of_origin = item.get('place_of_origin') or False
            is_public_domain = bool(item.get('is_public_domain'))

            artist = self.env['art_gallery.artist'].with_context(
                active_test=False,
            ).search(
                [('name', '=', artist_title)],
                limit=1,
            )
            if not artist:
                artist = self.env['art_gallery.artist'].create({
                    'name': artist_title,
                    'biography': artist_display,
                })
            artist._get_or_create_partner()

            image_base64 = False
            image_url = False
            if image_id:
                image_url = f'https://www.artic.edu/iiif/2/{image_id}/full/843,/0/default.jpg'
                try:
                    img_response = requests.get(image_url, headers=headers, timeout=15)
                    img_response.raise_for_status()
                    image_base64 = base64.b64encode(img_response.content)
                except requests.exceptions.RequestException as exc:
                    _logger.warning('Failed to download image for artwork %s: %s', external_id, exc)

            self.create({
                'name': title,
                'artist_id': artist.id,
                'artist_name': artist_title,
                'artist_display': artist_display,
                'external_id': external_id,
                'image': image_base64,
                'image_url': image_url,
                'year': year,
                'medium_display': medium_display,
                'dimensions': dimensions,
                'department': department,
                'place_of_origin': place_of_origin,
                'is_public_domain': is_public_domain,
            })
            created_count += 1
            if created_count % commit_every == 0:
                # Persist small batches so a later timeout only repeats a bounded
                # amount of work; repeated items are safe because of external_id.
                self.env.cr.commit()
                _logger.info('Committed %s artworks so far.', created_count)

        return created_count, True

    @api.model
    def get_gallery_data(self, offset=0, limit=10):
        domain = []
        total = self.search_count(domain)
        artworks = self.search(domain, offset=offset, limit=limit, order='id desc')        
        return {
            'total': total,
            'artworks': [{
                'id': artwork.id,
                'name': artwork.name,
                'artist_name': artwork.artist_name or '',
                'year': artwork.year or '',
                'image_src': f'/web/image/art_gallery.artwork/{artwork.id}/image' if artwork.image else False,
            } for artwork in artworks],
        }

    @api.model
    def get_dashboard_charts_data(self, year_from=None, year_to=None):
        """Return aggregated artwork counts by department and top 5 artists."""
        try:
            if year_from is not None and str(year_from).strip() != '':
                year_from = int(year_from)
            else:
                year_from = None

            if year_to is not None and str(year_to).strip() != '':
                year_to = int(year_to)
            else:
                year_to = None
        except (ValueError, TypeError):
            raise ValidationError("Los años deben ser números enteros. No se permiten letras ni símbolos.")

        domain = []
        if year_from:
            domain.append(('year', '>=', year_from))
        if year_to:
            domain.append(('year', '<=', year_to))

        # En Odoo 17+/19, _read_group recibe groupby y aggregates explícitos y
        # devuelve una lista de tuplas (valor_grupo, cantidad).
        dept_groups = self._read_group(
            domain=domain,
            groupby=['department'],
            aggregates=['__count'],
        )
        dept_counts = {}
        for dept, count in dept_groups:
            dept_name = (dept or '').strip()
            if not dept_name or 'unknown' in dept_name.lower() or 'unspecified' in dept_name.lower():
                label = 'Otros'
            else:
                label = dept_name
            dept_counts[label] = dept_counts.get(label, 0) + count

        by_department = [
            {'name': name, 'count': count}
            for name, count in sorted(dept_counts.items(), key=lambda item: item[1], reverse=True)
        ]

        # Para campos Many2one, cada tupla devuelve (recordset, count).
        # Excluimos nombres desconocidos para que el Top 5 represente artistas reales.
        artist_groups = self._read_group(
            domain=domain,
            groupby=['artist_id'],
            aggregates=['__count'],
        )
        artist_counts = {}
        for artist, count in artist_groups:
            artist_name = (artist.name or '').strip() if artist else ''
            normalized_name = artist_name.lower()
            if (
                not artist_name
                or 'unknown' in normalized_name
                or 'desconocido' in normalized_name
            ):
                continue
            artist_counts[artist_name] = artist_counts.get(artist_name, 0) + count

        top_artists = [
            {'name': name, 'count': count}
            for name, count in sorted(artist_counts.items(), key=lambda item: item[1], reverse=True)[:5]
        ]

        return {
            'by_department': by_department,
            'top_artists': top_artists,
        }

    @api.model
    def get_dashboard_data(
        self,
        year_from=None,
        year_to=None,
        artist_id=None,
        limit=20,
        offset=0,
    ):
        """Return paginated artworks and total count formatted for the dashboard."""

        # Intentar convertir a entero. Si el usuario escribió letras, lanzará error.
        try:
            if year_from is not None and str(year_from).strip() != '':
                year_from = int(year_from)
            else:
                year_from = None
                
            if year_to is not None and str(year_to).strip() != '':
                year_to = int(year_to)
            else:
                year_to = None
        except (ValueError, TypeError):
            raise ValidationError("Los años deben ser números enteros. No se permiten letras ni símbolos.")

        limit = max(1, int(limit or 20))
        offset = max(0, int(offset or 0))

        domain = []
        if year_from:
            domain.append(('year', '>=', year_from))
        if year_to:
            domain.append(('year', '<=', year_to))
        if artist_id not in (None, '', False):
            try:
                # El <select> envía el ID como string; los campos Many2one
                # deben compararse con el identificador entero correspondiente.
                artist_id = int(artist_id)
            except (TypeError, ValueError):
                raise ValidationError("El artista seleccionado no es válido.")
            domain.append(('artist_id', '=', artist_id))

        total = self.search_count(domain)
        # Incluimos id asc como desempate para que la paginación con LIMIT/OFFSET sea determinística.
        artworks = self.search(domain, offset=offset, limit=limit, order='year asc, id asc')
        result = []
        for artwork in artworks:
            result.append({
                'id': artwork.id,
                'name': artwork.name,
                'artist_name': artwork.artist_name or '',
                'year': artwork.year,
                'image': artwork.image.decode('utf-8') if artwork.image else None,
            })
        return {
            'total': total,
            'artworks': result,
        }
