/** @odoo-module **/
import { Component, onMounted, onWillUnmount, useState } from "@odoo/owl";
import { registry } from "@web/core/registry";

export class ImageLightbox extends Component {
    static template = "art_gallery.ImageLightboxTemplate";
    static props = {
        imageSrc: { type: String, optional: true },
        onClose: { type: Function, optional: true },
    };

    setup() {
        this.state = useState({ isOpen: false });
        this.onKeydown = (event) => {
            if (event.key === "Escape") {
                this.close();
            }
        };

        onMounted(() => {
            this.state.isOpen = Boolean(this.props.imageSrc);
            window.addEventListener("keydown", this.onKeydown);
        });
        onWillUnmount(() => {
            window.removeEventListener("keydown", this.onKeydown);
        });
    }

    /**
     * Close the lightbox and notify its parent component.
     *
     * @returns {void}
     */
    close() {
        this.state.isOpen = false;
        this.props.onClose?.();
    }
}

registry.category("components").add("ImageLightbox", ImageLightbox);
