from odoo import fields, models


class Department(models.Model):
    _name = 'art_gallery.department'
    _description = 'Artwork Department'

    name = fields.Char(string='Department Name', required=True)
    external_id = fields.Char(string='API External ID', index=True)
