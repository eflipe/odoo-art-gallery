/** @odoo-module **/
import { Component, onMounted, onWillStart, onWillUnmount, useRef, useState } from "@odoo/owl";
import { loadJS } from "@web/core/assets";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";

export class ArtGalleryAnalytics extends Component {
    setup() {
        /*
         * El ciclo de vida de este componente tiene tres momentos importantes:
         * 1. setup() prepara servicios, estado reactivo y referencias antes del render.
         * 2. onWillStart() carga dependencias y datos antes del primer render completo.
         * 3. onMounted() trabaja con el DOM ya existente; aquí los <canvas> sí se pueden usar.
         *
         * Este orden importa porque Chart.js necesita nodos DOM reales, mientras que
         * la carga de datos puede comenzar antes de que esos nodos sean creados.
         */
        this.orm = useService("orm");

        // useRef vincula estos objetos con los t-ref de la plantilla. Su propiedad `el`
        // queda disponible cuando OWL monta el componente; durante setup() aún no.
        this.departmentChartRef = useRef("departmentChart");
        this.artistChartRef = useRef("artistChart");

        // Chart.js mantiene estado interno y listeners, por eso conservamos cada
        // instancia: destruirla correctamente es más seguro que reemplazar el canvas.
        this.departmentChartInstance = null;
        this.artistChartInstance = null;

        /*
         * useState convierte este objeto en estado reactivo. OWL detectará los cambios
         * usados por la plantilla y volverá a renderizarla automáticamente. Chart.js
         * no conoce esa reactividad, por eso sus gráficos se actualizan explícitamente
         * desde loadChartData() mediante renderCharts().
         */
        this.state = useState({
            chartData: { by_department: [], top_artists: [] },
            isLoading: true,
            yearFrom: null,
            yearTo: null,
        });

        /*
         * Los hooks registran código para un momento concreto del ciclo de vida.
         * OWL espera esta promesa antes del montaje inicial, evitando que la vista
         * aparezca con una carga asíncrona incompleta.
         */
        onWillStart(async () => {
            await loadJS("/web/static/lib/Chart/Chart.js");
            try {
                await this.loadChartData();
            } finally {
                this.state.isLoading = false;
            }
        });

        // En este punto los t-ref ya apuntan a nodos con dimensiones reales, condición
        // necesaria para que Chart.js pueda dibujar sin temporizadores arbitrarios.
        onMounted(() => {
            this.renderCharts();
        });

        // Al abandonar la vista liberamos los eventos y observadores creados por Chart.js.
        onWillUnmount(() => {
            this.departmentChartInstance?.destroy();
            this.artistChartInstance?.destroy();
        });
    }

    async loadChartData() {
        // El cuarto argumento de orm.call contiene los kwargs que recibe el método
        // Python. Si el usuario deja un filtro vacío, null llega como None al backend.
        this.state.chartData = await this.orm.call(
            "art_gallery.artwork",
            "get_dashboard_charts_data",
            [],
            {
                year_from: this.state.yearFrom,
                year_to: this.state.yearTo,
            }
        );
        // Cambiar el estado actualiza la plantilla, pero no el canvas: Chart.js mantiene
        // una representación propia, así que debemos sincronizarlo explícitamente.
        this.renderCharts();
    }

    async onApplyFilter() {
        await this.loadChartData();
    }

    async onClearFilter() {
        this.state.yearFrom = null;
        this.state.yearTo = null;
        await this.loadChartData();
    }

    renderCharts() {
        // loadChartData() también se ejecuta antes del montaje inicial. Si la librería
        // aún no está disponible, onMounted() realizará el primer dibujo posteriormente.
        if (!window.Chart) {
            return;
        }

        const deptCanvas = this.departmentChartRef.el;
        const artistCanvas = this.artistChartRef.el;

        if (deptCanvas) {
            /*
             * Chart.js registra observadores, eventos y su propio estado en el canvas.
             * .destroy() libera todo eso; sin este paso, crear otro gráfico sobre el
             * mismo nodo puede dejar dos instancias compitiendo por él o producir
             * "Canvas is already in use". Por eso no hace falta borrar el HTML.
             */
            this.departmentChartInstance?.destroy();
            const deptData = this.state.chartData.by_department || [];
            this.departmentChartInstance = new window.Chart(deptCanvas, {
                type: "doughnut",
                data: {
                    /*
                     * map() recorre un array sin modificarlo y devuelve otro con un valor
                     * por elemento. El backend entrega objetos { name, count }, mientras
                     * Chart.js necesita arrays separados de etiquetas y de cantidades.
                     */
                    labels: deptData.map((d) => d.name),
                    datasets: [
                        {
                            data: deptData.map((d) => d.count),
                            backgroundColor: [
                                "#4e79a7",
                                "#f28e2b",
                                "#e15759",
                                "#76b7b2",
                                "#59a14f",
                                "#edc948",
                                "#b07aa1",
                                "#ff9da7",
                                "#9c755f",
                                "#bab0ac",
                            ],
                        },
                    ],
                },
                options: {
                    responsive: true,
                    // Permite que el gráfico se adapte a la altura fija del contenedor .card-body.
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: "bottom" },
                    },
                },
            });
        }

        if (artistCanvas) {
            // Aplicamos el mismo contrato de ciclo de vida para el segundo canvas.
            this.artistChartInstance?.destroy();
            const artistData = this.state.chartData.top_artists || [];
            this.artistChartInstance = new window.Chart(artistCanvas, {
                type: "bar",
                data: {
                    labels: artistData.map((a) => a.name),
                    datasets: [
                        {
                            label: "Obras",
                            data: artistData.map((a) => a.count),
                            backgroundColor: "#4e79a7",
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            // Muestra solo valores enteros en el eje Y (cantidad de obras).
                            ticks: { precision: 0 },
                        },
                    },
                },
            });
        }
    }
}

// Vincula el componente con su plantilla QWeb y lo registra como Client Action en Odoo.
ArtGalleryAnalytics.template = "art_gallery.AnalyticsTemplate";
registry.category("actions").add("art_gallery.analytics", ArtGalleryAnalytics);
