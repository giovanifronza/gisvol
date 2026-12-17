<?php
/**
 * Plugin Name: Mapa dos Voluntários
 * Description: Mapa interativo em Leaflet com clusters e variação de dados. Adicione o shortcode [gisvol_map] em qualquer página do WordPress para exibir o mapa.
 * Version: 1.3.0
 * Author: Equipe CNV
 */

// Evita acesso direto
if (!defined('ABSPATH')) {
    exit;
}

function gisvol_map_enqueue_scripts() {
    // Apenas carrega os scripts em páginas onde o shortcode existe. Por precaução global, carregue incondicionalmente primeiro.
    
    // Leaflet CSS via CDN
    wp_enqueue_style('leaflet-css', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', array(), '1.9.4');
    wp_enqueue_style('leaflet-markercluster-css', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css', array(), '1.5.3');
    wp_enqueue_style('leaflet-markercluster-default-css', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css', array(), '1.5.3');
    
    // Custom CSS
    wp_enqueue_style('gisvol-map-css', plugin_dir_url(__FILE__) . 'assets/css/style.css', array(), '1.3.0');

    // Leaflet JS via CDN
    wp_enqueue_script('leaflet-js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', array(), '1.9.4', true);
    wp_enqueue_script('leaflet-markercluster-js', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js', array('leaflet-js'), '1.5.3', true);
    
    // Turf JS (Spatial Analysis) via CDN
    wp_enqueue_script('turf-js', 'https://cdn.jsdelivr.net/npm/@turf/turf@6/turf.min.js', array(), '6.5.0', true);
    
    // Fallback GeoJSON Array Data para contingência Local/CORS
    wp_enqueue_script('gisvol-regional-data', plugin_dir_url(__FILE__) . 'assets/js/regionalData.js', array(), '1.0.0', true);

    // Base local de coordenadas dos municípios brasileiros (IBGE)
    wp_enqueue_script('gisvol-municipios-br', plugin_dir_url(__FILE__) . 'assets/js/municipiosBR.js', array(), '1.0.0', true);
    
    // Core Map JS
    wp_enqueue_script('gisvol-map-js', plugin_dir_url(__FILE__) . 'assets/js/map.js', array('leaflet-js', 'leaflet-markercluster-js', 'turf-js', 'gisvol-regional-data', 'gisvol-municipios-br'), '1.3.0', true);
}
add_action('wp_enqueue_scripts', 'gisvol_map_enqueue_scripts');

/**
 * Registra o Shortcode [gisvol_map]
 */
function gisvol_map_shortcode() {
    return '<div class="gisvol-wrapper"><div id="gisvol-map"></div></div>';
}
add_shortcode('gisvol_map', 'gisvol_map_shortcode');
