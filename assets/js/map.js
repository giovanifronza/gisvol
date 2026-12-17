document.addEventListener("DOMContentLoaded", () => {
    const mapElement = document.getElementById("gisvol-map");
    if (!mapElement) return;

    // Garante container flexível para o mapa ocupar 100% da área disponível no WP
    let wrapperElement = mapElement.closest('.gisvol-wrapper');
    if (!wrapperElement) {
        wrapperElement = document.createElement('div');
        wrapperElement.className = 'gisvol-wrapper';
        mapElement.parentNode.insertBefore(wrapperElement, mapElement);
        wrapperElement.appendChild(mapElement);
    }

    const API_TOKEN = '8f4a2b9e1c7d6e3f5a0b8c9d2e1f4a7b3c6d9e0f2a5b8c1d4e7f0a3b6c9d2e5f';
    const API_URL = `https://voluntarios.focolares.org.br/fichario/api-mapa/?token=${API_TOKEN}`;
    const CARTO_API_KEY = 'cb1_5q53_1_37cc1c79a339bbbe9b2bc040'; // Gere gratuitamente em https://carto.com/basemaps/apikey
    const GEOCODE_STORAGE_KEY = 'gisvol_geocode_cache_v1';

    // Aliases para distritos, regiões administrativas e grafias alternativas encontradas na base
    const CITY_ALIASES = {
        'AL|LUZIAPOLIS': [-9.855, -36.197],
        'DF|SAMAMBAIA': [-15.8753, -48.0847],
        'DF|TAGUATINGA': [-15.8333, -48.0564],
        'DF|BRASLANDIA': [-15.6786, -48.1981],
        'GO|EDILANDIA': [-15.7292, -48.7294],
        'GO|EDILANDIA MUNICIPIO DE COCALZINHO DE GOIAS': [-15.7292, -48.7294],
        'PE|ARCO VERDE': 'PE|ARCOVERDE',
        'PE|SINHAEM': 'PE|SIRINHAEM',
        'PE|ARASSOIABA': 'PE|ARACOIABA',
        'MA|SAO LUIZ': 'MA|SAO LUIS',
        'GO|TRINDADE GOIAS': 'GO|TRINDADE',
        'GO|VALPARAISO': 'GO|VALPARAISO DE GOIAS'
    };

    // Camadas de Mapa Base (Basemaps)
    const cartoKeyQuery = CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : '';

    const mapClaro = L.tileLayer(`https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png${cartoKeyQuery}`, {
        maxZoom: 19,
        subdomains: 'abcd',
        attribution: '© OpenStreetMap © CARTO'
    });

    const mapEscuro = L.tileLayer(`https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${cartoKeyQuery}`, {
        maxZoom: 19,
        subdomains: 'abcd',
        attribution: '© OpenStreetMap © CARTO'
    });

    const mapSatelite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: '© Esri'
    });

    const mapSateliteRotulos = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 19,
        attribution: '© Google'
    });

    const baseMaps = {
        "Mapa Claro": mapClaro,
        "Mapa Escuro": mapEscuro,
        "Satélite (Sem Rótulo)": mapSatelite,
        "Satélite (Com Rótulo)": mapSateliteRotulos
    };

    // Inicializa o mapa com foco central no Brasil e mapa claro ativado
    const map = L.map("gisvol-map", {
        center: [-14.235, -51.925],
        zoom: 4,
        layers: [mapClaro]
    });

    // Mantém o tamanho do mapa sincronizado com a div (especialmente no WP e ao recolher filtros)
    const refreshMapSize = () => {
        map.invalidateSize({ animate: false });
    };

    if (typeof ResizeObserver !== 'undefined') {
        const resizeObserver = new ResizeObserver(() => {
            refreshMapSize();
        });
        resizeObserver.observe(mapElement);
    }
    window.addEventListener('resize', refreshMapSize);
    requestAnimationFrame(refreshMapSize);

    // Adiciona barra de escala ao mapa
    L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

    // Banner de status (carregamento / erro)
    const statusBanner = document.createElement('div');
    statusBanner.className = 'gisvol-status-banner';
    statusBanner.style.display = 'none';
    mapElement.appendChild(statusBanner);

    const setStatus = (message, isError = false) => {
        if (!message) {
            statusBanner.style.display = 'none';
            statusBanner.textContent = '';
            statusBanner.classList.remove('is-error');
            return;
        }
        statusBanner.textContent = message;
        statusBanner.classList.toggle('is-error', isError);
        statusBanner.style.display = 'block';
    };

    // Cria LayerGroups (nível macro) para cada situação
    // Eles são usados para ligar/desligar todas as Regionais dessa situação de uma vez
    const layerVoluntario = L.layerGroup().addTo(map);
    const layerFormacao = L.layerGroup();
    const layerFalecido = L.layerGroup();
    const layerFaixaEtaria = L.layerGroup();

    const situacaoLayers = {
        'voluntario': layerVoluntario,
        'formacao': layerFormacao,
        'falecido': layerFalecido,
        'faixaetaria': layerFaixaEtaria
    };

    // Controle lateral de camadas (Janela de Filtros)
    const overlayMaps = {
        "<span style='color: #10b981;'><b>■</b></span> Voluntários": layerVoluntario,
        "<span style='color: #eab308;'><b>■</b></span> Em Formação": layerFormacao,
        "<span style='color: #3b82f6;'><b>■</b></span> Mariápolis Celeste": layerFalecido,
        "<span style='color: #8b5cf6;'><b>■</b></span> Média Etária": layerFaixaEtaria
    };
    const layerControl = L.control.layers(baseMaps, overlayMaps, { collapsed: true, position: 'topright' }).addTo(map);

    // Dicionário para armazenar ClusterGroups segregados por Situação e por Regional
    const ufClusters = {
        'voluntario': {},
        'formacao': {},
        'falecido': {},
        'faixaetaria': {}
    };

    const getSituacaoKey = (situacao) => {
        const s = (situacao || '').toLowerCase();
        if (s.includes('faixaetaria')) return 'faixaetaria';
        if (s.includes('formação') || s.includes('formacao')) return 'formacao';
        if (s.includes('celeste') || s.includes('falecido')) return 'falecido';
        return 'voluntario';
    };

    const isIgnoredSituacao = (situacao) => {
        const s = (situacao || '').toLowerCase();
        return s.includes('afastado') || s.includes('saiu');
    };

    const getUfClusterGroup = (situacao, regional) => {
        const sitKey = getSituacaoKey(situacao);
        const targetSit = ufClusters[sitKey] ? sitKey : 'voluntario';
        const regKey = (regional || 'OUTRO').toUpperCase();

        if (!ufClusters[targetSit][regKey]) {
            const cluster = L.markerClusterGroup({
                spiderfyOnMaxZoom: true,
                showCoverageOnHover: false,
                zoomToBoundsOnClick: true,
                iconCreateFunction: function (clusterNode) {
                    const colorClass = `cluster-${targetSit}`;
                    let displayText = clusterNode.getChildCount();
                    let tooltipText = 'Total de registros';

                    if (targetSit === 'faixaetaria') {
                        tooltipText = 'Média etária';
                        const markers = clusterNode.getAllChildMarkers();
                        let totalAge = 0;
                        let validAges = 0;
                        for (const m of markers) {
                            if (m.options && m.options.idade && m.options.idade > 0) {
                                totalAge += m.options.idade;
                                validAges++;
                            }
                        }
                        displayText = validAges > 0 ? Math.round(totalAge / validAges) : "-";
                    }

                    return new L.DivIcon({
                        html: `<div><span title="${tooltipText}">${displayText}</span></div>`,
                        className: `marker-cluster cluster-custom ${colorClass}`,
                        iconSize: new L.Point(40, 40)
                    });
                }
            });
            ufClusters[targetSit][regKey] = cluster;
            situacaoLayers[targetSit].addLayer(cluster);
        }
        return ufClusters[targetSit][regKey];
    };

    // Função para criar o ícone HTML com a cor baseada na situação
    const createCustomIcon = (situacao) => {
        const sitKey = getSituacaoKey(situacao);
        const colorClass = `marker-${sitKey}`;

        return L.divIcon({
            className: 'custom-div-icon',
            html: `<div class='marker-pin ${colorClass}'></div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });
    };

    // Função de criação de ícone para a Camada de Faixa Etária usando HSL
    const createCustomIconAge = (idadeStr, sitClass) => {
        const idade = parseInt(idadeStr, 10) || 0;
        let baseHue = 280; // Lilás
        if (sitClass === 'formacao') baseHue = 210; // Azul (Formação)

        let lightness = 85;
        if (idade >= 80) lightness = 15;
        else if (idade >= 70) lightness = 25;
        else if (idade >= 60) lightness = 35;
        else if (idade >= 50) lightness = 45;
        else if (idade >= 40) lightness = 55;
        else if (idade >= 30) lightness = 65;
        else if (idade >= 20) lightness = 75;

        if (idade === 0) {
            lightness = 50;
        }

        const colorStr = `hsl(${baseHue}, 80%, ${lightness}%)`;

        return L.divIcon({
            className: 'custom-div-icon',
            html: `<div class='marker-pin' style='background-color: ${colorStr}; border-color: #eee;'></div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });
    };

    // Normaliza nome de cidade para busca na base local (IBGE) e cache
    const normalizeCityName = (cidade, uf) => {
        let name = (cidade || '').trim();
        // Remove sufixo " - UF" (ex: "Rio de Janeiro - Rj")
        name = name.replace(/\s*-\s*[A-Za-z]{2}$/, '');
        // Remove sufixo " UF" quando repete a sigla do estado (ex: "Cruzeiro do Oeste Pr")
        if (uf) {
            const ufEscaped = uf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            name = name.replace(new RegExp(`\\s+${ufEscaped}$`, 'i'), '');
        }
        name = name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase()
            .replace(/-/g, ' ')
            .replace(/\bS\.\s+/g, 'SAO ')
            .replace(/\s+/g, ' ')
            .trim();
        return name;
    };

    // Cache em memória + localStorage para coordenadas geocodificadas via Nominatim
    const loadPersistedGeocodeCache = () => {
        try {
            const raw = localStorage.getItem(GEOCODE_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    };

    const persistedCache = loadPersistedGeocodeCache();
    const geocodeCache = { ...persistedCache };
    let lastNominatimCallAt = 0;

    const savePersistedGeocode = (key, coords) => {
        if (!coords) return;
        persistedCache[key] = coords;
        try {
            localStorage.setItem(GEOCODE_STORAGE_KEY, JSON.stringify(persistedCache));
        } catch (e) {
            // Ignora erro de cota/privacidade no localStorage
        }
    };

    const geocodeCityNominatim = async (cidade, uf, cacheKey) => {
        const cleanCity = (cidade || '').replace(/\s*-\s*[A-Za-z]{2}$/, '').trim();
        const query = `${cleanCity}, ${uf}, Brasil`;

        // Respeita limite mínimo de 1.1s entre requisições reais ao Nominatim
        const elapsed = Date.now() - lastNominatimCallAt;
        if (lastNominatimCallAt > 0 && elapsed < 1100) {
            await new Promise(r => setTimeout(r, 1100 - elapsed));
        }
        lastNominatimCallAt = Date.now();

        try {
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`;
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const data = await response.json();

            if (data && data.length > 0) {
                const coords = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
                geocodeCache[cacheKey] = coords;
                savePersistedGeocode(cacheKey, coords);
                return coords;
            }
        } catch (e) {
            console.warn("Erro no geocoding da cidade:", query, e);
        }

        // Marca como null na sessão atual para não consultar novamente em loop
        geocodeCache[cacheKey] = null;
        return null;
    };

    const resolveCityCoordinates = async (cidade, uf) => {
        const ufNorm = (uf || '').trim().toUpperCase();
        const cityNorm = normalizeCityName(cidade, ufNorm);
        if (!cityNorm || !ufNorm) return null;

        const key = `${ufNorm}|${cityNorm}`;
        if (Object.prototype.hasOwnProperty.call(geocodeCache, key)) {
            return geocodeCache[key];
        }

        const municipiosBR = window.gisvolMunicipiosBR || {};

        // 1. Verifica alias conhecido
        const alias = CITY_ALIASES[key];
        if (Array.isArray(alias)) {
            const coords = { lat: alias[0], lng: alias[1] };
            geocodeCache[key] = coords;
            return coords;
        }
        if (typeof alias === 'string' && municipiosBR[alias]) {
            const [lat, lng] = municipiosBR[alias];
            const coords = { lat, lng };
            geocodeCache[key] = coords;
            return coords;
        }

        // 2. Consulta instantânea na base local de municípios brasileiros (IBGE)
        if (municipiosBR[key]) {
            const [lat, lng] = municipiosBR[key];
            const coords = { lat, lng };
            geocodeCache[key] = coords;
            return coords;
        }

        // 3. Fallback para Nominatim apenas para localidades ausentes na base IBGE
        return await geocodeCityNominatim(cidade, ufNorm, key);
    };

    // === CONTROLE ESPACIAL GEOJSON ===
    let regionaisGeoJSON = null;
    const regionalLayersByName = {};

    const loadRegionais = async () => {
        try {
            const resp = await fetch('./assets/geojson/regional.geojson');
            if (resp.ok) {
                regionaisGeoJSON = await resp.json();
            } else {
                throw new Error("HTTP " + resp.status);
            }
        } catch (e) {
            console.warn("Fetch de regional.geojson indisponível. Carregando fallback (regionalData.js)");
            regionaisGeoJSON = window.gisvolRegionais;
        }

        if (regionaisGeoJSON) {
            const regionalColors = [
                '#ef4444', '#f97316', '#f59e0b', '#a855f7', '#eab308', '#84cc16',
                '#22c55e', '#6366f1', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9',
                '#3b82f6', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e'
            ];

            const getColorForRegional = (regionalKey) => {
                if (!regionalKey) return '#6b7280';
                let hash = 0;
                for (let i = 0; i < regionalKey.length; i++) {
                    hash = regionalKey.charCodeAt(i) + ((hash << 5) - hash);
                }
                return regionalColors[Math.abs(hash) % regionalColors.length];
            };

            const getDarkColorForText = (hex) => {
                if (!hex || hex.length !== 7) return hex;
                let r = parseInt(hex.slice(1, 3), 16);
                let g = parseInt(hex.slice(3, 5), 16);
                let b = parseInt(hex.slice(5, 7), 16);
                r = Math.floor(r * 0.40);
                g = Math.floor(g * 0.40);
                b = Math.floor(b * 0.40);
                return "#" + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
            };

            const regionaisLayer = L.geoJSON(regionaisGeoJSON, {
                style: function (feature) {
                    const color = getColorForRegional(feature.properties.nome);
                    return { color: color, weight: 2, opacity: 0.8, fillOpacity: 0.1, dashArray: '6, 6' };
                },
                onEachFeature: function (feature, layer) {
                    if (feature.properties && feature.properties.nome) {
                        regionalLayersByName[feature.properties.nome] = layer;
                        const color = getColorForRegional(feature.properties.nome);
                        const darkColor = getDarkColorForText(color);
                        layer.bindTooltip(`<span style="color: ${darkColor}; font-weight: 500;">${feature.properties.nome}</span>`, {
                            permanent: true,
                            direction: 'center',
                            className: 'regional-label'
                        });
                    }
                }
            });

            regionaisLayer.addTo(map);
            layerControl.addOverlay(regionaisLayer, "<span style='color: #6366f1;'><b>⬚</b></span> Limites das Regionais");
        }
    };

    // Usando Turf.js para cruzar Ponto com Polígono Geográfico (Regional)
    const findRegionalByCoordinate = (lat, lng, defaultUf) => {
        const fallback = (defaultUf || 'Outro').toUpperCase();

        if (!regionaisGeoJSON || !window.turf) {
            return fallback;
        }

        const point = turf.point([lng, lat]); // Formato Turf.js é sempre [Longitude, Latitude]

        for (const feature of regionaisGeoJSON.features) {
            if (turf.booleanPointInPolygon(point, feature)) {
                return feature.properties.nome || feature.properties.regional || fallback;
            }
        }

        return fallback;
    };

    let allVolunteers = [];

    const fitMapToClusters = () => {
        const globalBounds = L.latLngBounds();
        Object.keys(ufClusters).forEach(sitKey => {
            Object.values(ufClusters[sitKey]).forEach(cluster => {
                const clusterBounds = cluster.getBounds();
                if (clusterBounds && clusterBounds.isValid()) {
                    globalBounds.extend(clusterBounds);
                }
            });
        });

        if (globalBounds.isValid()) {
            map.fitBounds(globalBounds, { padding: [50, 50], maxZoom: 15 });
        }
    };

    const highlightRegionalPolygon = (selectedRegional) => {
        Object.entries(regionalLayersByName).forEach(([nome, layer]) => {
            const isSelected = Boolean(selectedRegional && nome === selectedRegional);
            layer.setStyle({
                weight: isSelected ? 3 : 2,
                opacity: isSelected ? 1 : (selectedRegional ? 0.45 : 0.8),
                fillOpacity: isSelected ? 0.2 : (selectedRegional ? 0.04 : 0.1)
            });
        });
    };

    const zoomToRegional = (selectedRegional) => {
        highlightRegionalPolygon(selectedRegional);

        if (!selectedRegional) {
            fitMapToClusters();
            return;
        }

        const regionalLayer = regionalLayersByName[selectedRegional];
        if (regionalLayer && typeof regionalLayer.getBounds === 'function') {
            const bounds = regionalLayer.getBounds();
            if (bounds && bounds.isValid()) {
                map.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
                return;
            }
        }

        fitMapToClusters();
    };

    const populateRegionalOptions = (regionalSelect) => {
        if (!regionalSelect) return;
        const previousValue = regionalSelect.value;

        const regionaisSet = new Set(Object.keys(regionalLayersByName));
        allVolunteers.forEach(v => {
            if (v._resolvedRegional) regionaisSet.add(v._resolvedRegional);
        });
        const regionaisUnicas = Array.from(regionaisSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));

        regionalSelect.innerHTML = '';

        const defaultOption = document.createElement("option");
        defaultOption.value = "";
        defaultOption.innerText = "Todos os Regionais / Territórios";
        regionalSelect.appendChild(defaultOption);

        regionaisUnicas.forEach(reg => {
            const opt = document.createElement("option");
            opt.value = reg;
            opt.innerText = reg;
            regionalSelect.appendChild(opt);
        });

        if (previousValue && regionaisSet.has(previousValue)) {
            regionalSelect.value = previousValue;
        }
    };

    let summaryPanel;
    let summaryTitle;
    const summaryValues = {};

    const createSummaryPanel = () => {
        if (summaryPanel) return;

        summaryPanel = document.createElement("section");
        summaryPanel.className = "gisvol-summary";
        summaryPanel.setAttribute("aria-label", "Totais dos dados exibidos no mapa");

        const header = document.createElement("div");
        header.className = "gisvol-summary-header";

        summaryTitle = document.createElement("p");
        summaryTitle.className = "gisvol-summary-title";
        summaryTitle.textContent = "Total Nacional";

        const toggleButton = document.createElement("button");
        toggleButton.type = "button";
        toggleButton.className = "gisvol-summary-toggle";
        toggleButton.setAttribute("aria-expanded", "true");
        toggleButton.setAttribute("aria-label", "Recolher totalizadores");
        toggleButton.textContent = "▲";

        header.append(summaryTitle, toggleButton);

        const list = document.createElement("dl");
        list.className = "gisvol-summary-list";
        [
            ["volunteers", "Voluntários"],
            ["formation", "Em formação"],
            ["deceased", "Falecidos"],
            ["age", "Média etária"]
        ].forEach(([key, label]) => {
            const row = document.createElement("div");
            row.className = "gisvol-summary-row";
            const term = document.createElement("dt");
            term.textContent = label;
            const value = document.createElement("dd");
            value.textContent = "—";
            summaryValues[key] = value;
            row.append(term, value);
            list.appendChild(row);
        });

        summaryPanel.append(header, list);
        mapElement.appendChild(summaryPanel);
        L.DomEvent.disableClickPropagation(summaryPanel);
        L.DomEvent.disableScrollPropagation(summaryPanel);

        toggleButton.addEventListener("click", () => {
            const isCollapsed = summaryPanel.classList.toggle("is-collapsed");
            toggleButton.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
            toggleButton.setAttribute("aria-label", isCollapsed ? "Reabrir totalizadores" : "Recolher totalizadores");
            toggleButton.textContent = isCollapsed ? "▼" : "▲";
            summaryTitle.textContent = isCollapsed ? "Totais" : summaryTitle.dataset.fullTitle || "Total Nacional";
        });
    };

    const updateSummaryPanel = (items, filterCity, filterRegional) => {
        if (!summaryPanel) return;

        const cityName = filterCity.trim();
        const matchingRegionals = new Set(items.map(item => item._resolvedRegional).filter(Boolean));
        const inferredRegional = cityName && matchingRegionals.size === 1 ? matchingRegionals.values().next().value : "";
        const fullTitle = filterRegional || inferredRegional || (cityName ? `Cidade: ${cityName}` : "Total Nacional");
        summaryTitle.dataset.fullTitle = fullTitle;
        if (!summaryPanel.classList.contains("is-collapsed")) {
            summaryTitle.textContent = fullTitle;
        }

        let volunteers = 0;
        let formation = 0;
        let deceased = 0;
        let ageTotal = 0;
        let ageCount = 0;

        items.forEach(item => {
            const total = Math.max(1, parseInt(item.total, 10) || 1);
            const age = parseInt(item.idade, 10) || 0;
            const sitKey = getSituacaoKey(item.situacao);

            if (sitKey === "voluntario") volunteers += total;
            if (sitKey === "formacao") formation += total;
            if (sitKey === "falecido") deceased += total;
            if ((sitKey === "voluntario" || sitKey === "formacao") && age > 0) {
                ageTotal += age * total;
                ageCount += total;
            }
        });

        const numberFormat = new Intl.NumberFormat("pt-BR");
        summaryValues.volunteers.textContent = numberFormat.format(volunteers);
        summaryValues.formation.textContent = numberFormat.format(formation);
        summaryValues.age.textContent = ageCount ? `${(ageTotal / ageCount).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} anos` : "—";
        summaryValues.deceased.textContent = numberFormat.format(deceased);
    };

    const createFilterUI = () => {
        const existingFilters = wrapperElement.querySelector('.gisvol-filters');
        if (existingFilters) {
            return;
        }

        const filtersDiv = document.createElement("div");
        filtersDiv.className = "gisvol-filters";

        const headerDiv = document.createElement("div");
        headerDiv.className = "gisvol-filters-header";

        const labelText = document.createElement("span");
        labelText.className = "gisvol-filter-label";
        labelText.innerText = "Filtros";

        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "gisvol-filter-toggle";
        toggleBtn.setAttribute("aria-expanded", "true");
        toggleBtn.innerText = "Recolher ▲";

        headerDiv.appendChild(labelText);
        headerDiv.appendChild(toggleBtn);
        filtersDiv.appendChild(headerDiv);

        const fieldsDiv = document.createElement("div");
        fieldsDiv.className = "gisvol-filter-fields";

        const createInputGroup = (id, placeholder) => {
            const wrapper = document.createElement("div");
            wrapper.className = "gisvol-filter-wrapper";

            const input = document.createElement("input");
            input.type = "text";
            input.placeholder = placeholder;
            input.className = "gisvol-filter-input";
            input.id = id;

            const clearBtn = document.createElement("button");
            clearBtn.type = "button";
            clearBtn.className = "gisvol-clear-btn";
            clearBtn.innerHTML = "&times;";
            clearBtn.style.display = "none";
            clearBtn.title = "Limpar filtro";

            wrapper.appendChild(input);
            wrapper.appendChild(clearBtn);

            return { wrapper, input, clearBtn };
        };

        const cityGroup = createInputGroup("gisvol-filter-city", "Filtrar por cidade...");

        const regionalWrapper = document.createElement("div");
        regionalWrapper.className = "gisvol-filter-wrapper";

        const regionalSelect = document.createElement("select");
        regionalSelect.className = "gisvol-filter-input";
        regionalSelect.id = "gisvol-filter-regional";
        regionalSelect.setAttribute("aria-label", "Filtrar por Regional ou Território");
        populateRegionalOptions(regionalSelect);

        regionalWrapper.appendChild(regionalSelect);

        fieldsDiv.appendChild(regionalWrapper);
        fieldsDiv.appendChild(cityGroup.wrapper);
        filtersDiv.appendChild(fieldsDiv);

        wrapperElement.insertBefore(filtersDiv, mapElement);
        createSummaryPanel();

        const updateFilterHeaderLabel = () => {
            const isCollapsed = filtersDiv.classList.contains("is-collapsed");
            const hasActiveFilter = Boolean(cityGroup.input.value.trim() || regionalSelect.value);
            labelText.innerText = (isCollapsed && hasActiveFilter) ? "Filtros (ativos)" : "Filtros";
        };

        toggleBtn.addEventListener("click", () => {
            const collapsed = filtersDiv.classList.toggle("is-collapsed");
            toggleBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
            toggleBtn.innerText = collapsed ? "▼" : "▲";
            updateFilterHeaderLabel();
            requestAnimationFrame(refreshMapSize);
        });

        const debouncedRender = () => {
            updateFilterHeaderLabel();
            renderMarkers(cityGroup.input.value, regionalSelect.value);
        };

        const setupEvents = (group) => {
            group.input.addEventListener("input", () => {
                group.clearBtn.style.display = group.input.value.length > 0 ? "block" : "none";
                debouncedRender();
            });

            group.clearBtn.addEventListener("click", () => {
                group.input.value = "";
                group.clearBtn.style.display = "none";
                group.input.focus();
                debouncedRender();
            });
        };

        setupEvents(cityGroup);
        regionalSelect.addEventListener("change", () => {
            debouncedRender();
            zoomToRegional(regionalSelect.value);
        });
    };

    const renderMarkers = (filterCity = "", filterRegional = "") => {
        // Limpa todos os marcadores atuais antes de reaplicar o filtro
        Object.keys(ufClusters).forEach(sitKey => {
            Object.keys(ufClusters[sitKey]).forEach(regKey => {
                ufClusters[sitKey][regKey].clearLayers();
            });
        });

        const fc = normalizeCityName(filterCity, "");
        const fr = filterRegional.trim();
        const matchingItems = allVolunteers.filter(item => {
            const hasCity = fc === "" || item._normalizedCity.includes(fc);
            const hasRegional = fr === "" || item._resolvedRegional === fr;
            return hasCity && hasRegional && !isIgnoredSituacao(item.situacao);
        });
        updateSummaryPanel(matchingItems, filterCity, fr);

        const batches = {
            'voluntario': {},
            'formacao': {},
            'falecido': {},
            'faixaetaria': {}
        };

        const pushToBatch = (sitKey, regional, marker) => {
            if (!batches[sitKey][regional]) {
                batches[sitKey][regional] = [];
            }
            batches[sitKey][regional].push(marker);
        };

        for (const item of allVolunteers) {
            const hasCity = fc === "" || item._normalizedCity.includes(fc);
            const hasRegional = fr === "" || item._resolvedRegional === fr;

            if (!hasCity || !hasRegional) continue;
            if (isIgnoredSituacao(item.situacao)) continue;

            const sitClass = getSituacaoKey(item.situacao);
            const coords = item._resolvedCoords;
            const regional = item._resolvedRegional;
            const total = Math.max(1, parseInt(item.total, 10) || 1);
            const idade = parseInt(item.idade, 10) || 0;
            const iconSituacao = createCustomIcon(item.situacao);
            const iconAge = (sitClass === 'voluntario' || sitClass === 'formacao')
                ? createCustomIconAge(idade, sitClass)
                : null;

            // Expande conforme o campo `total` da API para manter totalizadores regionais e spiderfy fiéis
            for (let i = 0; i < total; i++) {
                const marker = L.marker([coords.lat, coords.lng], {
                    icon: iconSituacao
                });
                pushToBatch(sitClass, regional, marker);

                if (iconAge) {
                    const markerAge = L.marker([coords.lat, coords.lng], {
                        icon: iconAge,
                        idade: idade
                    });
                    pushToBatch('faixaetaria', regional, markerAge);
                }
            }
        }

        // Adiciona os marcadores em lote para melhor desempenho nos clusters
        Object.keys(batches).forEach(sitKey => {
            Object.keys(batches[sitKey]).forEach(regional => {
                const clusterGroup = getUfClusterGroup(sitKey, regional);
                clusterGroup.addLayers(batches[sitKey][regional]);
            });
        });
    };

    const fetchApiData = async () => {
        try {
            const apiRes = await fetch(API_URL);
            if (!apiRes.ok) {
                throw new Error("HTTP " + apiRes.status);
            }
            const data = await apiRes.json();
            if (data && !Array.isArray(data) && data.erro) {
                throw new Error(data.erro);
            }
            if (!Array.isArray(data)) {
                throw new Error("Formato inesperado de resposta da API.");
            }
            console.log("Dados carregados diretamente da API:", data.length, "registros");
            return data;
        } catch (err) {
            const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
            if (isLocalhost) {
                console.warn("Acesso direto à API bloqueado no ambiente local. Usando proxy local (/api-mapa):", err.message);
                const proxyRes = await fetch('./api-mapa');
                if (!proxyRes.ok) {
                    throw new Error("Proxy local HTTP " + proxyRes.status);
                }
                const proxyData = await proxyRes.json();
                if (!Array.isArray(proxyData)) {
                    throw new Error(proxyData && proxyData.erro ? proxyData.erro : "Formato inválido no proxy local.");
                }
                console.log("Dados carregados via proxy local da API:", proxyData.length, "registros");
                return proxyData;
            }
            throw err;
        }
    };

    const loadData = async () => {
        setStatus("Carregando mapa e dados da API...");

        // 1. Carrega Polígonos do GeoJSON e monta o combobox de Regionais/Territórios
        await loadRegionais();
        createFilterUI();

        // 2. Consome os dados diretamente da API
        let rawData = [];
        try {
            rawData = await fetchApiData();
        } catch (e) {
            console.error("Falha ao carregar dados da API:", e);
            setStatus("Não foi possível carregar os dados da API.", true);
            return;
        }

        // 3. Resolve coordenadas por cidade/UF e vincula à Regional
        allVolunteers = [];
        for (const item of rawData) {
            if (isIgnoredSituacao(item.situacao)) continue;

            let coords = null;
            if (item.cidade && item.uf) {
                coords = await resolveCityCoordinates(item.cidade, item.uf);
            }

            if (coords && !Number.isNaN(coords.lat) && !Number.isNaN(coords.lng)) {
                item._resolvedCoords = coords;
                item._resolvedRegional = findRegionalByCoordinate(coords.lat, coords.lng, item.uf);
                item._normalizedCity = normalizeCityName(item.cidade, item.uf);
                allVolunteers.push(item);
            }
        }

        // 4. Atualiza as opções do combobox e renderiza respeitando eventuais filtros ativos
        const regionalSelect = document.getElementById("gisvol-filter-regional");
        const cityInput = document.getElementById("gisvol-filter-city");
        populateRegionalOptions(regionalSelect);

        const currentRegional = regionalSelect ? regionalSelect.value : "";
        const currentCity = cityInput ? cityInput.value : "";
        renderMarkers(currentCity, currentRegional);
        setStatus(null);

        // 5. Ajusta o zoom para caber todos os pontos na tela ao carregar (se nenhum regional estiver selecionado)
        if (!currentRegional) {
            fitMapToClusters();
        }
    };

    // Inicia a carga dos dados
    loadData();
});
