from odoo import models
from odoo.exceptions import UserError


class Artwork(models.Model):
    _inherit = 'art_gallery.artwork'

    def action_create_sale(self):
        self.ensure_one()
        sale_model = self.env['art_marketplace.artwork_sale']
        active_sale = sale_model.search([
            ('artwork_id', '=', self.id),
            ('state', '!=', 'sold'),
        ], limit=1)
        if active_sale:
            raise UserError("Esta obra ya tiene una venta activa")

        sale = sale_model.create({
            'artwork_id': self.id,
            'artist_id': self.artist_id.id,
            'price': 0.0,
        })
        return {
            'type': 'ir.actions.act_window',
            'res_model': 'art_marketplace.artwork_sale',
            'res_id': sale.id,
            'view_mode': 'form',
            'target': 'current',
        }
