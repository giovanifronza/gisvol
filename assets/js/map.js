document.addEventListener("DOMContentLoaded", () => {
    const mapElement = document.getElementById("gisvol-map");
    if (!mapElement) return;

    // Camadas de Mapa Base (Basemaps)
    const mapClaro = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap'
    });

    const mapEscuro = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        attribution: '© CARTO'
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

    // Adiciona barra de escala ao mapa
    L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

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
        "<span style='color: #3b82f6;'><b>■</b></span> Em Formação": layerFormacao,
        "<span style='color: #8b5cf6;'><b>■</b> Média Etária</span>": layerFaixaEtaria,
        "<span style='color: #4b5563;'><b>■</b></span> Mariápolis Celeste": layerFalecido
    };
    // Salva a referência na variável layerControl para podermos adicionar novas opções depois
    const layerControl = L.control.layers(baseMaps, overlayMaps, { collapsed: false, position: 'topright' }).addTo(map);

    // Dicionário para armazenar ClusterGroups segregados por Situação E por Estado (UF)
    const ufClusters = {
        'voluntario': {},
        'formacao': {},
        'falecido': {},
        'faixaetaria': {}
    };

    const getUfClusterGroup = (situacao, uf) => {
        let sitKey = 'voluntario';
        let s = (situacao || '').toLowerCase();
        if (s.includes('formação') || s.includes('formacao')) sitKey = 'formacao';
        else if (s.includes('celeste') || s.includes('falecido')) sitKey = 'falecido';
        else if (s.includes('faixaetaria')) sitKey = 'faixaetaria';

        const ufKey = (uf || 'OUTRO').toUpperCase();

        // Fallback caso venha alguma situação inesperada
        const targetSit = ufClusters[sitKey] ? sitKey : 'voluntario';

        if (!ufClusters[targetSit][ufKey]) {
            const cluster = L.markerClusterGroup({
                spiderfyOnMaxZoom: true,
                showCoverageOnHover: false,
                zoomToBoundsOnClick: true,
                iconCreateFunction: function (clusterNode) {
                    const colorClass = `cluster-${targetSit}`;
                    let displayText = clusterNode.getChildCount();

                    if (targetSit === 'faixaetaria') {
                        const markers = clusterNode.getAllChildMarkers();
                        let totalAge = 0;
                        let validAges = 0;
                        for (const m of markers) {
                            if (m.options && m.options.idade && m.options.idade > 0) {
                                totalAge += m.options.idade;
                                validAges++;
                            }
                        }
                        if (validAges > 0) {
                            displayText = Math.round(totalAge / validAges);
                        } else {
                            displayText = "-";
                        }
                    }

                    // Retorna um ícone de cluster customizado que recebe a cor da `situacao` (targetSit)
                    return new L.DivIcon({
                        html: `<div><span title="Média de idade">${displayText}</span></div>`,
                        className: `marker-cluster cluster-custom ${colorClass}`,
                        iconSize: new L.Point(40, 40)
                    });
                }
            });
            ufClusters[targetSit][ufKey] = cluster;

            // Atrela o cluster à macro-camada da sua respectiva situação
            situacaoLayers[targetSit].addLayer(cluster);
        }
        return ufClusters[targetSit][ufKey];
    };

    // Função para criar o ícone HTML com a cor baseada na situação
    const createCustomIcon = (situacao) => {
        let colorClass = '';
        let s = (situacao || '').toLowerCase();
        if (s.includes('formação') || s.includes('formacao')) colorClass = 'marker-formacao';
        else if (s.includes('celeste') || s.includes('falecido')) colorClass = 'marker-falecido';
        else colorClass = 'marker-voluntario';

        return L.divIcon({
            className: 'custom-div-icon',
            html: `<div class='marker-pin ${colorClass}'></div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            popupAnchor: [0, -12]
        });
    };

    // Função de criação de ícone para A Camada de Faixa Etária usando HSL
    const createCustomIconAge = (idadeStr, sitClass) => {
        const idade = parseInt(idadeStr) || 0;
        let baseHue = 150; // Verde padrão (Voluntário)
        if (sitClass === 'formacao') baseHue = 210; // Azul (Formação)

        // Escurece aos poucos (reduz a luminosidade) com o passar da idade:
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
            iconAnchor: [12, 12],
            popupAnchor: [0, -12]
        });
    };


    // Cache simples em memória para não consultar a mesma cidade duas vezes na API Nominatim
    const geocodeCache = {};

    const geocodeCity = async (cidade, uf) => {
        const query = `${cidade}, ${uf}, Brasil`;
        if (geocodeCache[query]) {
            return geocodeCache[query];
        }

        try {
            // Requisição com header User-Agent para respeitar a policy do OSM (Nominatim)
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`;
            const response = await fetch(url, { headers: { 'User-Agent': 'Gisvol-Map-App/1.0' } });
            const data = await response.json();

            if (data && data.length > 0) {
                const coords = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
                geocodeCache[query] = coords;
                return coords;
            }
        } catch (e) {
            console.error("Erro no geocoding da cidade:", query, e);
        }
        return null;
    };

    // === CONTROLE ESPACIAL GEOJSON ===
    let regionaisGeoJSON = null;

    // Tenta carregar os polígonos das Regionais
    // Aviso: No Chrome via 'file://', requisições fetch para arquivos locais são bloqueadas por CORS.
    const loadRegionais = async () => {
        try {
            // Tenta o arquivo GeoJSON final primeiro (A prova de balas no WordPress)
            const resp = await fetch('./assets/geojson/regional.geojson');
            if (resp.ok) {
                regionaisGeoJSON = await resp.json();
            } else {
                throw new Error("HTTP " + resp.status);
            }
        } catch (e) {
            // Se falhar por causa do CORS (ambiente local via file://), resgata o plano B
            console.warn("Fetch bloqueado pelo CORS local. Carregando Fallback Plan B (regionalData.js)");
            regionaisGeoJSON = window.gisvolRegionais;
        }

        if (regionaisGeoJSON) {
            // Paleta rica de cores para colorir cada regional de uma cor única de forma determinística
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
                // Escurecer a cor original em 60%
                r = Math.floor(r * 0.40);
                g = Math.floor(g * 0.40);
                b = Math.floor(b * 0.40);
                return "#" + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
            };

            // Cria a camada vetorial do GeoJSON com Rótulos (Labels)
            const regionaisLayer = L.geoJSON(regionaisGeoJSON, {
                style: function (feature) {
                    // Pinta o polígono com a cor espelhada (hashing) para o ID desta regional
                    const color = getColorForRegional(feature.properties.nome);
                    return { color: color, weight: 2, opacity: 0.8, fillOpacity: 0.1, dashArray: '6, 6' };
                },
                onEachFeature: function (feature, layer) {
                    // Adiciona o campo NOME da Regional fixo no centro do polígono
                    if (feature.properties && feature.properties.nome) {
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

            // Ativa a exibição por padrão
            regionaisLayer.addTo(map);

            // Adiciona a opção de ligar/desligar na janela de controle do Leaflet
            layerControl.addOverlay(regionaisLayer, "<span style='color: #6366f1;'><b>⬚</b></span> Limites das Regionais");
        }
    };

    // Usando Turf.js para cruzar Ponto (Member) com Polígono Geográfico (Regional)
    const findRegionalByCoordinate = (lat, lng, defaultUf) => {
        const fallback = (defaultUf || 'Outro').toUpperCase();

        if (!regionaisGeoJSON || !window.turf) {
            return fallback;
        }

        const point = turf.point([lng, lat]); // Formato Turf.js é sempre [Longitude, Latitude]

        for (const feature of regionaisGeoJSON.features) {
            if (turf.booleanPointInPolygon(point, feature)) {
                // Retorna o NOME extenso para aparecer na lista de seleção. Fallback para sigla.
                return feature.properties.nome || feature.properties.regional || fallback;
            }
        }

        return fallback;
    };

    let allVolunteers = [];

    const createFilterUI = () => {
        const filtersDiv = document.createElement("div");
        filtersDiv.className = "gisvol-filters";

        const labelText = document.createElement("span");
        labelText.className = "gisvol-filter-label";
        labelText.innerText = "Filtros:";
        filtersDiv.appendChild(labelText);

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
            clearBtn.style.display = "none"; // Oculto caso vazio
            clearBtn.title = "Limpar filtro";

            wrapper.appendChild(input);
            wrapper.appendChild(clearBtn);

            return { wrapper, input, clearBtn };
        };

        const nameGroup = createInputGroup("gisvol-filter-name", "Buscar por nome...");
        const cityGroup = createInputGroup("gisvol-filter-city", "Buscar por cidade...");

        const regionaisSet = new Set();
        allVolunteers.forEach(v => {
            if (v._resolvedRegional) regionaisSet.add(v._resolvedRegional);
        });
        const regionaisUnicas = Array.from(regionaisSet).sort();

        const regionalWrapper = document.createElement("div");
        regionalWrapper.className = "gisvol-filter-wrapper";

        const regionalSelect = document.createElement("select");
        regionalSelect.className = "gisvol-filter-input";
        regionalSelect.id = "gisvol-filter-regional";

        const defaultOption = document.createElement("option");
        defaultOption.value = "";
        defaultOption.innerText = "Todas as Regionais";
        regionalSelect.appendChild(defaultOption);

        regionaisUnicas.forEach(reg => {
            const opt = document.createElement("option");
            opt.value = reg;
            opt.innerText = reg;
            regionalSelect.appendChild(opt);
        });

        regionalWrapper.appendChild(regionalSelect);

        filtersDiv.appendChild(nameGroup.wrapper);
        filtersDiv.appendChild(cityGroup.wrapper);
        filtersDiv.appendChild(regionalWrapper);

        // Inserir antes do div do mapa
        mapElement.parentNode.insertBefore(filtersDiv, mapElement);

        const debouncedRender = () => {
            renderMarkers(nameGroup.input.value, cityGroup.input.value, regionalSelect.value);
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

        setupEvents(nameGroup);
        setupEvents(cityGroup);
        regionalSelect.addEventListener("change", debouncedRender);
    };

    const renderMarkers = (filterName = "", filterCity = "", filterRegional = "") => {
        // Limpa TODOS os marcadores atuais para aplicar o filtro
        Object.keys(ufClusters).forEach(sitKey => {
            Object.keys(ufClusters[sitKey]).forEach(ufKey => {
                ufClusters[sitKey][ufKey].clearLayers();
            });
        });

        const fn = filterName.trim().toLowerCase();
        const fc = filterCity.trim().toLowerCase();
        const fr = filterRegional.trim(); // Match exato do select

        for (const item of allVolunteers) {
            const nomeCompleto = `${item.nome || ''} ${item.sobrenome || ''}`;
            const hasName = nomeCompleto.toLowerCase().includes(fn);
            const hasCity = (item.cidade || '').toLowerCase().includes(fc);
            const hasRegional = fr === "" || item._resolvedRegional === fr;

            // Ignorar se não passar nos filtros
            if (!hasName || !hasCity || !hasRegional) continue;

            let s = (item.situacao || '').toLowerCase();

            // Ignorar afastados completamente
            if (s.includes('afastado') || s.includes('saiu')) {
                continue;
            }

            let sitClass = 'voluntario';
            let sitLabel = 'Voluntário';

            if (s.includes('formação') || s.includes('formacao')) { sitClass = 'formacao'; sitLabel = 'Em Formação'; }
            else if (s.includes('celeste') || s.includes('falecido')) { sitClass = 'falecido'; sitLabel = 'Mariápolis Celeste'; }

            const coords = item._resolvedCoords;
            const marker = L.marker([coords.lat, coords.lng], {
                icon: createCustomIcon(item.situacao)
            });

            const popupHtml = `
                <div class="gisvol-popup-content">
                    <h3>${item.nome} ${item.sobrenome || ''}</h3>
                    ${item.idade ? `<p><strong>Idade:</strong> ${item.idade} anos</p>` : ''}
                    <p><strong>Cidade:</strong> ${item.cidade} - ${item.uf}</p>
                    <p><strong>Situação:</strong> <span class="badge ${sitClass}">${sitLabel}</span></p>
                </div>
            `;
            marker.bindPopup(popupHtml);

            // Determina as regionais (já resolvidas na carga inicial)
            const regional = item._resolvedRegional;

            // Popula o cluster tradicional por situação
            const clusterGroup = getUfClusterGroup(item.situacao, regional);
            clusterGroup.addLayer(marker);

            // Popula cluster paralelo para FAIXA ETÁRIA (Se estiver vivo/ativo)
            if (sitClass === 'voluntario' || sitClass === 'formacao') {
                const markerAge = L.marker([coords.lat, coords.lng], {
                    icon: createCustomIconAge(item.idade, sitClass),
                    idade: parseInt(item.idade) || 0
                });
                markerAge.bindPopup(popupHtml);
                const clusterGroupAge = getUfClusterGroup("faixaetaria", regional);
                clusterGroupAge.addLayer(markerAge);
            }
        }
    };

    const loadData = async () => {
        // 1. Carrega Polígonos do GeoJSON
        await loadRegionais();

        // 2. Busca os dados da API Real. Se falhar, usa os Mocks locais.
        let rawData = [];
        try {
            const apiRes = await fetch('https://voluntarios.focolares.org.br/fichario/api-mapa.php');
            if (apiRes.ok) {
                rawData = await apiRes.json();
                console.log("Dados carregados da API Real:", rawData.length, "registros");
            } else {
                throw new Error("HTTP " + apiRes.status);
            }
        } catch (e) {
            console.warn("Falha ao contatar a API Real. Usando mockData.js local como teste.");
            rawData = window.gisvolMockData || [];
        }

        // 3. Itera os dados, resolve as coordenadas e adiciona ao cache local
        for (const item of rawData) {
            let coords = null;

            if (item.lat && item.lng) {
                coords = { lat: parseFloat(item.lat), lng: parseFloat(item.lng) };
            } else if (item.cidade && item.uf) {
                await new Promise(r => setTimeout(r, 1100));
                coords = await geocodeCity(item.cidade, item.uf);
            }

            if (coords) {
                item._resolvedCoords = coords;
                item._resolvedRegional = findRegionalByCoordinate(coords.lat, coords.lng, item.uf);
                allVolunteers.push(item);
            }
        }

        // 4. Cria a UI e renderiza a primeira vez sem filtros
        createFilterUI();
        renderMarkers("", "");

        // 5. Ajustar o zoom para caber todos os pontos na tela ao carregar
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

    // Inicia a carga dos dados
    loadData();
});
