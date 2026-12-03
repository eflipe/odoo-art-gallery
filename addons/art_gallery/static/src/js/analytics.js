/** @odoo-module **/
import { Component, onMounted, onWillStart, onWillUnmount, useRef, useState } from "@odoo/owl";
import { loadJS } from "@web/core/assets";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";

export class ArtGalleryAnalytics extends Component {
    setup() {
        // Servicio ORM de Odoo para invocar métodos @api.model del backend.
        this.orm = useService("orm");
        // useRef conecta los atributos t-ref del XML con los elementos <canvas> reales del DOM.
        this.departmentChartRef = useRef("departmentChart");
        this.artistChartRef = useRef("artistChart");
        // Guardamos las instancias de Chart.js para destruirlas al desmontar o redibujar.
        this.departmentChartInstance = null;
        this.artistChartInstance = null;

        this.state = useState({
            chartData: { by_department: [], top_artists: [] },
            isLoading: true,
        });

        // 1. onWillStart se ejecuta ANTES de insertar el template en el DOM.
        // OWL espera a que esta promesa resuelva antes de renderizar por primera vez.
        onWillStart(async () => {
            // Carga Chart.js bajo demanda solo cuando el usuario abre la vista Analytics.
            await loadJS("/web/static/lib/Chart/Chart.js");
            try {
                this.state.chartData = await this.orm.call(
                    "art_gallery.artwork",
                    "get_dashboard_charts_data",
                    []
                );
            } finally {
                this.state.isLoading = false;
            }
        });

        // 2. onMounted se dispara DESPUÉS de que OWL inserta los <canvas> en el DOM real.
        // Aquí ambos nodos ya existen y tienen dimensiones, por lo que Chart.js puede dibujar sin setTimeout.
        onMounted(() => {
            this.renderCharts();
        });

        // 3. onWillUnmount limpia las instancias de Chart.js al salir de la pantalla para evitar fugas de memoria.
        onWillUnmount(() => {
            this.departmentChartInstance?.destroy();
            this.artistChartInstance?.destroy();
        });
    }

    renderCharts() {
        // Verificación defensiva por si Chart.js no estuviera disponible en window.
        if (!window.Chart) {
            return;
        }

        const deptCanvas = this.departmentChartRef.el;
        const artistCanvas = this.artistChartRef.el;

        if (deptCanvas) {
            // Destruir la instancia previa evita el error "Canvas is already in use" si se vuelve a dibujar.
            this.departmentChartInstance?.destroy();
            const deptData = this.state.chartData.by_department || [];
            this.departmentChartInstance = new window.Chart(deptCanvas, {
                type: "doughnut",
                data: {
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
