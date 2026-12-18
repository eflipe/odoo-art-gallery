/** @odoo-module **/
import { Component, onWillStart, useRef, useState } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";

const PAGE_SIZE = 20;

export class ArtGalleryDashboardTs extends Component {
    setup() {
        this.orm = useService("orm");
        this.action = useService("action");
        this.dashboardContainerRef = useRef("dashboardContainer");
        this.state = useState({
            artworks: [],
            artists: [],
            page: 1,
            totalArtworks: 0,
            artist_id: null,
            yearFrom: null,
            yearTo: null,
            isLoading: false,
            errorMsg: null,
        });
        onWillStart(async () => {
            // Al montar la vista, cargamos primero las opciones del desplegable y luego las obras.
            await this.loadArtists();
            await this.loadArtworks();
        });
    }
    async loadArtists() {
        // El backend filtra los artistas por obra_count y devuelve solo id y name.
        // Así el desplegable no muestra opciones que producirían una lista vacía.
        this.state.artists = await this.orm.call(
            "art_gallery.artist",
            "get_artists_with_artworks",
            []
        );
    }
    async loadArtworks() {
        // Limpiamos errores previos antes de validar y consultar los nuevos filtros.
        this.state.errorMsg = null;
        // Validamos el rango de años antes de llamar al backend.
        if (this.state.yearFrom !== null && this.state.yearFrom < 0) {
            this.state.errorMsg = "El año 'Desde' no puede ser negativo.";
            return;
        }
        if (this.state.yearTo !== null && this.state.yearTo < 0) {
            this.state.errorMsg = "El año 'Hasta' no puede ser negativo.";
            return;
        }
        if (this.state.yearFrom !== null && this.state.yearTo !== null && this.state.yearFrom > this.state.yearTo) {
            this.state.errorMsg = "El año 'Desde' no puede ser mayor que el año 'Hasta'.";
            return;
        }
        this.state.isLoading = true;
        // OFFSET calcula cuántas obras saltar según la página de 20 elementos actual.
        const offset = (this.state.page - 1) * PAGE_SIZE;
        try {
            // Llamamos al backend con los filtros y los parámetros de paginación.
            const data = await this.orm.call("art_gallery.artwork", "get_dashboard_data", [], {
                year_from: this.state.yearFrom,
                year_to: this.state.yearTo,
                // onArtistChange mantiene este ID numérico y el backend vuelve a validarlo.
                // Filtra las obras por artista solo si el usuario seleccionó una opción.
                artist_id: this.state.artist_id,
                limit: PAGE_SIZE,
                offset,
            });
            this.state.artworks = data.artworks;
            this.state.totalArtworks = data.total;
        }
        catch (error) {
            console.error("Error loading artworks", error);
            this.state.errorMsg = "Ocurrió un error al conectar con el servidor.";
        }
        finally {
            this.state.isLoading = false;
        }
    }
    get totalPages() {
        // Siempre devuelve al menos 1 para mostrar "Página 1 de 1" cuando no hay resultados.
        return Math.max(1, Math.ceil(this.state.totalArtworks / PAGE_SIZE));
    }
    async nextPage() {
        // Solo avanza si todavía existe una página posterior.
        if (this.state.page < this.totalPages) {
            this.state.page += 1;
            await this.loadArtworks();
            this.scrollToTop();
        }
    }
    async prevPage() {
        // Impide que la página actual sea menor que uno.
        if (this.state.page > 1) {
            this.state.page -= 1;
            await this.loadArtworks();
            this.scrollToTop();
        }
    }
    async onApplyFilter() {
        // Al cambiar filtros comenzamos siempre desde la primera página.
        this.state.page = 1;
        await this.loadArtworks();
        this.scrollToTop();
    }
    async onArtistChange(ev) {
        const val = ev.target.value;
        // El HTML entrega los valores del <select> como strings.
        // La opción vacía representa explícitamente "Todos los artistas".
        this.state.artist_id = val === "" ? null : parseInt(val, 10);

        // Aplicamos el filtro inmediatamente para evitar que la selección visual
        // y los resultados mostrados queden desincronizados.
        await this.onApplyFilter();
    }
    async onClearFilter() {
        // Restablece todos los criterios para volver al conjunto completo de obras.
        this.state.yearFrom = null;
        this.state.yearTo = null;
        this.state.artist_id = null;
        this.state.page = 1;
        await this.loadArtworks();
    }
    /**
     * Scroll the dashboard container back to its first content.
     *
     * @returns {void}
     */
    scrollToTop() {
        this.dashboardContainerRef.el?.scrollTo({
            top: 0,
            behavior: "smooth",
        });
    }
    /**
     * Open the selected artwork in its form view.
     *
     * @param {Object} artwork artwork data displayed by the dashboard
     * @returns {Promise} action service promise
     */
    openArtwork(artwork) {
        return this.action.doAction({
            type: "ir.actions.act_window",
            res_model: "art_gallery.artwork",
            res_id: artwork.id,
            views: [[false, "form"]],
            target: "new",
        });
    }
}
ArtGalleryDashboardTs.template = "art_gallery.DashboardTsTemplate";
registry.category("actions").add("art_gallery.dashboard_ts", ArtGalleryDashboardTs);
