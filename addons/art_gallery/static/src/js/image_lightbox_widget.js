/** @odoo-module **/
import { useState } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { ImageField } from "@web/views/fields/image/image_field";
import { ImageLightbox } from "./lightbox";

export class ImageLightboxField extends ImageField {
    static template = "art_gallery.ImageLightboxFieldTemplate";
    static components = { ImageLightbox };

    setup() {
        super.setup();
        this.lightboxOpen = useState({ value: false, imageSrc: "" });
    }

    get imageSrc() {
        const recordId = this.props.record.resId;
        if (recordId && this.props.record.resModel) {
            return `/web/image/${encodeURIComponent(
                this.props.record.resModel
            )}/${recordId}/${encodeURIComponent(this.props.name)}`;
        }
        const imageUrl = this.props.record.data.image_url;
        if (imageUrl) {
            return imageUrl;
        }
        const image = this.props.record.data[this.props.name];
        if (image) {
            return image.startsWith("data:")
                ? image
                : `data:image/png;base64,${image}`;
        }
        return "";
    }

    /**
     * Open the lightbox for the current image.
     *
     * @param {MouseEvent} event click event from the image wrapper
     * @returns {void}
     */
    openLightbox(event) {
        const renderedImage = event.currentTarget.querySelector("img");
        const imageSrc = this.imageSrc || renderedImage?.currentSrc;
        if (imageSrc) {
            this.lightboxOpen.imageSrc = imageSrc;
            this.lightboxOpen.value = true;
        }
    }

    /**
     * Close the current image lightbox.
     *
     * @returns {void}
     */
    closeLightbox() {
        this.lightboxOpen.value = false;
        this.lightboxOpen.imageSrc = "";
    }
}

registry.category("fields").add("image_lightbox", {
    component: ImageLightboxField,
});
