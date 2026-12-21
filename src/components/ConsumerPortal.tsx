import React, { useMemo, useState } from 'react';
import { 
  Building, Home, Filter, ChevronUp, ChevronDown, Trees, Calendar, CheckCircle2, X, BarChart3
} from 'lucide-react';
import { GisLayer, BasemapOption, AppMode } from '../types/gis';
import { DualRangeSlider } from './DualRangeSlider';
import { 
  extractFeaturesMetrics, 
  extractUhFromProperties,
  normalizeSearchText,
  extractYearFromProperties,
  filterFeatures,
  getFeatureMunicipio,
  getFeatureProtocolo,
  getFeatureDisplayProtocolo,
  getFeatureDispensa,
  getFeatureSituacao
} from '../utils/geoJsonParser';

interface ConsumerPortalProps {
  layers: GisLayer[];
  onSelectFeature: (feature: GeoJSON.Feature) => void;
  onFilterChange: (
    municipio: string, 
    empreendedor: string, 
    protocolo: string, 
    dispensa: string, 
    anoRange: [number, number] | null
  ) => void;
  municipioFilter: string;
  empreendedorFilter: string;
  protocoloFilter: string;
  dispensaFilter: string;
  anoFilter: [number, number] | null;
  onOpenGlobalFilters: () => void;
  globalFiltersCount: number;
  onClearGlobalFilters: () => void;
  onClearAllFilters?: () => void;
  activeBasemap?: BasemapOption;
  onSelectBasemap?: (basemap: BasemapOption) => void;
  appMode?: AppMode;
}

export const ConsumerPortal: React.FC<ConsumerPortalProps> = ({
  layers,
  onSelectFeature,
  onFilterChange,
  municipioFilter,
  empreendedorFilter,
  protocoloFilter,
  dispensaFilter,
  anoFilter,
  onOpenGlobalFilters,
  globalFiltersCount,
  onClearGlobalFilters,
  onClearAllFilters,
}) => {
  const [showAnoFilter, setShowAnoFilter] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(true);
  const [isResultsExpanded, setIsResultsExpanded] = useState(true);
  const [isResultsDismissed, setIsResultsDismissed] = useState(false);

  // Extract all features from visible layers after applying layer filters (excluding overlay layers)
  const allFeatures = useMemo(() => {
    const list: GeoJSON.Feature[] = [];
    layers.filter(l => l.visible && !l.ignoreGlobalFilter).forEach(l => {
      if (l.data && l.data.features) {
        const visibleFeatures = filterFeatures(l.data.features, l.filters);
        list.push(...visibleFeatures);
      }
    });
    return list;
  }, [layers]);

  // Extract unique municipalities in the dataset (normalized & sorted)
  // Extract from raw visible features to ensure the dropdown NEVER collapses when a filter is applied
  const municipalities = useMemo(() => {
    const map = new Map<string, string>(); // normKey -> displayKey
    layers.filter(l => l.visible && !l.ignoreGlobalFilter).forEach(l => {
      if (l.data && l.data.features) {
        l.data.features.forEach(f => {
          const p = f.properties || {};
          const rawMun = getFeatureMunicipio(p);
          if (rawMun && rawMun.trim()) {
            const trimmed = rawMun.trim();
            const norm = normalizeSearchText(trimmed);
            if (!map.has(norm)) {
              map.set(norm, trimmed);
            }
          }
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [layers]);

  // Extract unique protocols and dispensas from raw features so suggestions never vanish
  const protocolosList = useMemo(() => {
    const set = new Set<string>();
    layers.filter(l => l.visible && !l.ignoreGlobalFilter).forEach(l => {
      if (l.data && l.data.features) {
        l.data.features.forEach(f => {
          const p = f.properties || {};
          const rawProt = getFeatureProtocolo(p);
          if (rawProt && rawProt.trim()) {
            // Protocolo é estritamente sequencial desde o início: sem /ano
            const seq = String(rawProt).trim().split('/')[0].trim();
            if (seq) {
              set.add(seq);
            }
          }
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [layers]);

  const dispensasList = useMemo(() => {
    const set = new Set<string>();
    layers.filter(l => l.visible && !l.ignoreGlobalFilter).forEach(l => {
      if (l.data && l.data.features) {
        l.data.features.forEach(f => {
          const p = f.properties || {};
          const rawDisp = getFeatureDispensa(p);
          if (rawDisp && rawDisp.trim()) {
            set.add(rawDisp.trim());
          }
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [layers]);

  // Extract global available year range from all raw features in visible layers
  // This avoids collapsing the range when an active year filter is applied (preventing 2020-2022 lockup)
  const globalAnoRange = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    layers.filter(l => l.visible && !l.ignoreGlobalFilter).forEach(l => {
      if (l.data && l.data.features) {
        l.data.features.forEach(f => {
          const p = f.properties || {};
          const numAno = extractYearFromProperties(p);
          if (numAno !== null) {
            if (numAno < min) min = numAno;
            if (numAno > max) max = numAno;
          }
        });
      }
    });
    // Se nenhum ano for encontrado em todo o dataset, mostrar um range padrão (ex: 2000 a ano atual)
    if (min === Infinity || max === -Infinity) {
      const currentYear = new Date().getFullYear();
      return [2000, currentYear] as [number, number];
    }
    if (min === max) {
      return [min - 1, max + 1] as [number, number];
    }
    return [min, max] as [number, number];
  }, [layers]);

  // Key metrics calculation using coherent extractor for 'ÁREA TOTAL DA GLEBA/M²' & 'Nº DE LOTES UNIDADES HABITACIONAIS'
  const stats = useMemo(() => {
    return extractFeaturesMetrics(allFeatures);
  }, [allFeatures]);

  // Total geral de empreendimentos nas camadas visíveis (sem filtros) para contextualizar o recorte filtrado
  const totalAvailableCount = useMemo(() => {
    return layers
      .filter(l => l.visible && !l.ignoreGlobalFilter)
      .reduce((acc, l) => acc + (l.data?.features?.length || 0), 0);
  }, [layers]);

  const hasTextSearch = Boolean(municipioFilter.trim() || empreendedorFilter.trim() || protocoloFilter.trim() || dispensaFilter.trim());
  const hasQuickFilter = hasTextSearch || !!anoFilter;
  const hasLayerFilters = layers.some(l => l.filters && l.filters.length > 0);
  const hasAnyFilter = hasQuickFilter || globalFiltersCount > 0 || hasLayerFilters;

  // Filtered matching list for quick dropdown / preview:
  // Auto-expand when text query, quick filter, or advanced filters are active
  const filteredList = useMemo(() => {
    if (!hasTextSearch && globalFiltersCount === 0 && !hasLayerFilters) return [];
    return allFeatures;
  }, [allFeatures, hasTextSearch, globalFiltersCount, hasLayerFilters]);

  const previewList = useMemo(() => {
    return filteredList.slice(0, 40);
  }, [filteredList]);

  // Reset dismissed state whenever user alters search inputs
  React.useEffect(() => {
    setIsResultsDismissed(false);
  }, [municipioFilter, empreendedorFilter, protocoloFilter, dispensaFilter]);

  const handleClearAll = () => {
    setShowAnoFilter(false);
    setIsResultsDismissed(true);
    onFilterChange('', '', '', '', null);
    if (onClearGlobalFilters) {
      onClearGlobalFilters();
    }
    if (onClearAllFilters) {
      onClearAllFilters();
    }
  };

  return (
    <div className="bg-slate-50/95 backdrop-blur-md border-b-2 border-red-600/20 px-4 sm:px-6 py-2.5 text-xs text-slate-900 z-20 shadow-md">
      <div className="w-full flex flex-col gap-2.5">
        {/* Panel Header */}
        <div 
          className="flex items-center justify-between text-red-700 font-bold px-1 cursor-pointer select-none"
          onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
        >
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4" />
            <span className="text-[13px] uppercase tracking-wide">Filtros de Empreendimentos</span>
          </div>
          <div className="p-1 hover:bg-slate-200/50 rounded-full transition-colors">
            {isFiltersExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>

        {isFiltersExpanded && (
          <>
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3.5 animate-in fade-in slide-in-from-top-2 duration-300">
            {/* Container de Filtros de Busca (Grid 2x2 perfeitamente alinhado em 2 linhas de h-9) */}
            <div className="flex-1 flex flex-col md:flex-row gap-2.5 items-stretch relative">
              {/* Grid 2x2 dos 4 Campos de Busca Textual (Colunas 100% alinhadas verticalmente) */}
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Coluna 1, Linha 1: Município */}
                <div className="relative z-50 flex items-center h-9">
                  <select
                    value={municipioFilter}
                    onChange={(e) => onFilterChange(e.target.value, empreendedorFilter, protocoloFilter, dispensaFilter, anoFilter)}
                    className="w-full h-9 px-3 pr-8 bg-white/95 border border-slate-300/80 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-red-600 transition-all shadow-2xs appearance-none cursor-pointer"
                  >
                    <option value="">Todos Municípios</option>
                    {municipalities.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  {municipioFilter ? (
                    <button
                      type="button"
                      onClick={() => onFilterChange('', empreendedorFilter, protocoloFilter, dispensaFilter, anoFilter)}
                      className="absolute right-7 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                      title="Limpar município"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  ) : null}
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500 text-[10px]">
                    ▼
                  </div>
                </div>

                {/* Coluna 2, Linha 1: Empreendedor */}
                <div className="relative z-50 flex items-center h-9">
                  <input
                    type="text"
                    placeholder="Empreendedor / Interessado"
                    value={empreendedorFilter}
                    onChange={(e) => onFilterChange(municipioFilter, e.target.value, protocoloFilter, dispensaFilter, anoFilter)}
                    className="w-full h-9 px-3 pr-7 bg-white/95 border border-slate-300/80 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-600 transition-all shadow-2xs"
                  />
                  {empreendedorFilter && (
                    <button
                      type="button"
                      onClick={() => onFilterChange(municipioFilter, '', protocoloFilter, dispensaFilter, anoFilter)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                      title="Limpar empreendedor"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Coluna 1, Linha 2: Protocolo (Alinhado exatamente abaixo de Município) */}
                <div className="relative z-50 flex items-center h-9">
                  <input
                    type="text"
                    placeholder="Nº Protocolo (ex: 17197)"
                    value={protocoloFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      // Protocolo e Dispensa são mutualmente exclusivos
                      onFilterChange(municipioFilter, empreendedorFilter, val, val ? '' : dispensaFilter, anoFilter);
                    }}
                    className="w-full h-9 px-3 pr-7 bg-white/95 border border-slate-300/80 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-600 transition-all shadow-2xs"
                    list="protocolos-datalist"
                  />
                  {protocoloFilter && (
                    <button
                      type="button"
                      onClick={() => onFilterChange(municipioFilter, empreendedorFilter, '', dispensaFilter, anoFilter)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                      title="Limpar protocolo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  <datalist id="protocolos-datalist">
                    {protocolosList.map(p => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>

                {/* Coluna 2, Linha 2: Dispensa (Alinhado exatamente abaixo de Empreendedor) */}
                <div className="relative z-50 flex items-center h-9">
                  <input
                    type="text"
                    placeholder="Nº Dispensa (ex: 123/2024)"
                    value={dispensaFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      // Protocolo e Dispensa são mutualmente exclusivos
                      onFilterChange(municipioFilter, empreendedorFilter, val ? '' : protocoloFilter, val, anoFilter);
                    }}
                    className="w-full h-9 px-3 pr-7 bg-white/95 border border-slate-300/80 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-600 transition-all shadow-2xs"
                    list="dispensas-datalist"
                  />
                  {dispensaFilter && (
                    <button
                      type="button"
                      onClick={() => onFilterChange(municipioFilter, empreendedorFilter, protocoloFilter, '', anoFilter)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                      title="Limpar dispensa"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  <datalist id="dispensas-datalist">
                    {dispensasList.map(p => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Coluna de Ações e Controles (2 linhas de h-9 sincronizadas com o grid) */}
              <div className="flex flex-row md:flex-col justify-between gap-2 shrink-0">
                {/* Linha 1 de Botões: Filtros Avançados + Limpar */}
                <div className="flex items-center gap-1.5 h-9">
                  <button
                    onClick={onOpenGlobalFilters}
                    className={`h-9 px-3 rounded-xl text-xs flex items-center gap-1.5 transition-colors border shadow-2xs cursor-pointer shrink-0 whitespace-nowrap ${
                      globalFiltersCount > 0
                        ? 'bg-indigo-50 border-indigo-500/40 text-indigo-700 font-semibold ring-1 ring-indigo-500/20'
                        : 'bg-white/95 border-slate-300/80 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                    title="Filtros Avançados Globais"
                  >
                    <Filter className="w-3.5 h-3.5 text-indigo-500" />
                    <span className="whitespace-nowrap">Avançados</span>
                    {globalFiltersCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-indigo-600 text-[10px] text-white rounded-full font-mono tabular-nums leading-none">
                        {globalFiltersCount}
                      </span>
                    )}
                  </button>

                  {hasAnyFilter && (
                    <button
                      onClick={handleClearAll}
                      className="h-9 px-3 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 hover:border-red-300 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 shrink-0 whitespace-nowrap shadow-2xs cursor-pointer"
                      title="Limpar todos os filtros da busca"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Limpar</span>
                    </button>
                  )}
                </div>

                {/* Linha 2 de Botões: Filtro de Ano */}
                <div className="flex items-center gap-1.5 h-9">
                  {globalAnoRange && (
                    <div className="relative z-50 flex items-center shrink-0 h-9">
                      <button
                        type="button"
                        onClick={() => setShowAnoFilter(!showAnoFilter)}
                        className={`h-9 px-3 rounded-xl flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all border shadow-2xs text-xs cursor-pointer ${
                          anoFilter
                            ? 'bg-red-50 border-red-500 text-red-700 font-semibold ring-1 ring-red-500/20'
                            : showAnoFilter
                            ? 'bg-slate-100 border-slate-400 text-slate-900'
                            : 'bg-white/95 border-slate-300/80 text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                        }`}
                        title="Filtro por Ano de Entrada"
                      >
                        <Calendar className="w-3.5 h-3.5 text-red-600" />
                        <span className="whitespace-nowrap tabular-nums">
                          {anoFilter ? `${anoFilter[0]}–${anoFilter[1]}` : 'Filtrar Ano'}
                        </span>
                      </button>

                      {anoFilter && (
                        <button
                          type="button"
                          onClick={() => onFilterChange(municipioFilter, empreendedorFilter, protocoloFilter, dispensaFilter, null)}
                          className="ml-1 p-1 text-slate-400 hover:text-red-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Remover filtro de ano"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {showAnoFilter && (
                        <>
                          <div 
                            className="fixed inset-0 z-40 bg-transparent" 
                            onClick={() => setShowAnoFilter(false)} 
                          />
                          <div className="absolute top-full right-0 mt-2 w-[290px] sm:w-[320px] z-50 animate-in fade-in zoom-in-95 duration-150">
                            <DualRangeSlider
                              min={globalAnoRange[0]}
                              max={globalAnoRange[1]}
                              value={anoFilter}
                              onChange={(value) => {
                                onFilterChange(municipioFilter, empreendedorFilter, protocoloFilter, dispensaFilter, value);
                              }}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Search Preview Results Popup (Vertical Dropdown) */}
              {(hasQuickFilter || globalFiltersCount > 0 || hasLayerFilters) && !isResultsDismissed && filteredList.length > 0 && (
                <div className="absolute top-full left-0 w-full md:w-[420px] mt-2 bg-white/95 backdrop-blur-xl border border-slate-300/80 rounded-xl shadow-2xl flex flex-col p-1.5 gap-0.5 overflow-hidden z-[100]">
                  <div className="px-2 pt-1 pb-1.5 mb-1 border-b border-slate-200/80 text-[10px] text-slate-500 font-semibold uppercase tracking-wider flex items-center justify-between">
                    <span>Resultados da Busca</span>
                    <div className="flex items-center gap-1.5">
                      <span>{filteredList.length} encontrados</span>
                      <button 
                        onClick={() => setIsResultsExpanded(!isResultsExpanded)}
                        className="p-1 hover:bg-slate-200/50 rounded-md transition-colors text-slate-400 hover:text-slate-600 cursor-pointer"
                        title={isResultsExpanded ? "Recolher resultados" : "Expandir resultados"}
                      >
                        {isResultsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      <button 
                        onClick={() => setIsResultsDismissed(true)}
                        className="p-1 hover:bg-slate-200/50 rounded-md transition-colors text-slate-400 hover:text-slate-600 cursor-pointer"
                        title="Fechar pré-visualização"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  
                  <div className={`overflow-y-auto results-scrollbar transition-all duration-300 ease-in-out ${isResultsExpanded ? 'max-h-[350px] opacity-100' : 'max-h-0 opacity-0'}`}>
                    <div className="flex flex-col gap-0.5">
                  {previewList.map((f, idx) => {
                    const p = f.properties || {};
                    
                    let title = 'Sem identificação';
                    const rawProt = getFeatureProtocolo(p);
                    const rawDisp = getFeatureDispensa(p);
                    const dispProt = getFeatureDisplayProtocolo(p);

                    if (rawProt) {
                      title = `Protocolo ${dispProt}`;
                    } else if (rawDisp) {
                      title = `Dispensa ${rawDisp}`;
                    } else if (p['NOME DO EMPREENDIMENTO'] || p.nome_empreendimento || p.empreendimento) {
                      title = String(p['NOME DO EMPREENDIMENTO'] || p.nome_empreendimento || p.empreendimento);
                    }

                    let badge = null;

                    const rawSit = getFeatureSituacao(p);
                    if (rawSit) {
                      const normSit = normalizeSearchText(rawSit);
                      if (normSit.includes('DISPENS')) {
                        badge = (
                          <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md bg-orange-500/10 text-orange-700 text-[9px] border border-orange-500/20 font-semibold ml-2 shrink-0">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Dispensado
                          </span>
                        );
                      } else if (normSit.includes('APROVAD') || normSit.includes('CERTIFICAD')) {
                        badge = (
                          <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md bg-emerald-500/10 text-emerald-700 text-[9px] border border-emerald-500/20 font-semibold ml-2 shrink-0">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Certificado
                          </span>
                        );
                      }
                    } else if (rawDisp) {
                      badge = (
                        <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md bg-orange-500/10 text-orange-700 text-[9px] border border-orange-500/20 font-semibold ml-2 shrink-0">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          Dispensado
                        </span>
                      );
                    } else if (rawProt) {
                      badge = (
                        <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md bg-emerald-500/10 text-emerald-700 text-[9px] border border-emerald-500/20 font-semibold ml-2 shrink-0">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          Certificado
                        </span>
                      );
                    }

                    const mun = p.municipio || p.cidade || p.MUNICIPIO || '';
                    const prop = p.PROPRIETARIO || p.proprietario || p.Proprietario || p.interessado_empreendedor || p.Interessado || p.INTERESSADO || '';
                    const uh = extractUhFromProperties(p);
                    
                    return (
                      <button
                        key={idx}
                        onClick={() => onSelectFeature(f)}
                        className="w-full text-left px-2.5 py-2 bg-transparent hover:bg-slate-100/80 rounded-lg text-slate-800 transition-colors flex items-center gap-2 group"
                        title={`Clique para centralizar no mapa: ${title}`}
                      >
                        <div className="p-1.5 bg-slate-100 group-hover:bg-red-50/60 rounded-md border border-slate-300 group-hover:border-red-600/30 transition-colors shrink-0">
                          <Building className="w-3.5 h-3.5 text-slate-500 group-hover:text-red-600 transition-colors" />
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col">
                          <div className="flex items-center">
                            <span className="font-semibold text-[11px] truncate">{title}</span>
                            {badge}
                          </div>
                          {(mun || prop) && (
                            <span className="text-[10px] text-slate-500 font-mono truncate">
                              {mun}
                              {mun && prop && ' • '}
                              {prop}
                            </span>
                          )}
                        </div>
                        {uh > 0 && (
                          <div className="flex flex-col items-end shrink-0 ml-2">
                            <span className="text-[8px] text-slate-500 uppercase tracking-wider mb-[2px]">Lotes/UH</span>
                            <span className="text-[10px] px-1.5 py-[1px] bg-red-50/40 text-red-500 rounded-md font-mono font-bold border border-red-600/20">
                              {uh}
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                    </div>
                    {filteredList.length > previewList.length && (
                      <div className="px-3 py-1.5 text-[10px] text-slate-500 text-center bg-slate-50 border-t border-slate-200">
                        Exibindo os primeiros {previewList.length} de {filteredList.length} resultados. Todos estão visíveis no mapa.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Painel Unificado de Indicadores (Compacto e discreto, alinhado aos filtros) */}
            <div className="flex flex-col justify-center h-[80px] px-3 py-1.5 bg-white/75 border border-slate-200/90 rounded-xl shrink-0 min-w-[215px] divide-y divide-slate-200/60">
              {/* Total de Empreendimentos */}
              <div className="flex items-center justify-between gap-4 py-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  <BarChart3 className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>Empreendimentos</span>
                </div>
                <div className="text-xs font-bold text-slate-800 font-mono tabular-nums whitespace-nowrap">
                  {allFeatures.length.toLocaleString('pt-BR')}
                  {hasAnyFilter && totalAvailableCount !== allFeatures.length && (
                    <span className="text-[10px] font-normal text-slate-400 ml-1">
                      / {totalAvailableCount.toLocaleString('pt-BR')}
                    </span>
                  )}
                </div>
              </div>

              {/* Unidades / Lotes (UH) */}
              <div
                className="flex items-center justify-between gap-4 py-0.5"
                title="Soma total do campo Nº de Unidades Habitacionais (UH)"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  <Home className="w-3 h-3 text-red-500/80 shrink-0" />
                  <span>Unidades / Lotes</span>
                </div>
                <div className="text-xs font-bold text-red-600 font-mono tabular-nums whitespace-nowrap">
                  {stats.totalUh > 0 ? stats.totalUh.toLocaleString('pt-BR') : '0'}{' '}
                  <span className="text-[10px] font-medium text-red-400">UH</span>
                </div>
              </div>

              {/* Área Mapeada (ha) */}
              <div
                className="flex items-center justify-between gap-4 py-0.5"
                title={`Área total da gleba: ${stats.totalAreaM2.toLocaleString('pt-BR')} m²`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  <Trees className="w-3 h-3 text-emerald-600/80 shrink-0" />
                  <span>Área Mapeada</span>
                </div>
                <div className="text-xs font-bold text-emerald-700 font-mono tabular-nums whitespace-nowrap">
                  {stats.totalHectares}{' '}
                  <span className="text-[10px] font-medium text-emerald-600/80">ha</span>
                </div>
              </div>
            </div>
          </div>
          </>
        )}
      </div>
    </div>
  );
};

