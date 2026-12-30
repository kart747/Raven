import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiUrl } from '../api';

// One hook per API resource so caching and loading/error states are shared across components.

export const useParties = () =>
  useQuery({ queryKey: ['parties'], queryFn: () => apiGet('/api/v1/parties') });

export const useDashboardStats = (year) =>
  useQuery({ queryKey: ['donation-stats', year], queryFn: () => apiGet('/api/v1/donations/stats', { year }) });

export const useCandidateStateSummary = (house = 'Lok Sabha') =>
  useQuery({
    queryKey: ['candidate-state-summary', house],
    queryFn: () => apiGet('/api/v1/candidates/state-summary', { house }),
  });

export const useStateCandidates = (state, house = 'Lok Sabha') =>
  useQuery({
    queryKey: ['candidates', 'state', state, house],
    queryFn: () => apiGet('/api/v1/candidates', { state, house, sort_by: 'assets', limit: 200 }),
    enabled: !!state,
  });

export const useCandidates = (params) =>
  useQuery({
    queryKey: ['candidates', params],
    queryFn: () => apiGet('/api/v1/candidates', params),
    placeholderData: keepPreviousData,
  });

export const useElections = () =>
  useQuery({ queryKey: ['elections'], queryFn: () => apiGet('/api/v1/candidates/elections') });

export const useStateNgoSummary = (state) =>
  useQuery({
    queryKey: ['ngo-state-summary', state],
    queryFn: () => apiGet(`/api/v1/ngos/state-summary/${encodeURIComponent(state)}`),
    enabled: !!state,
  });

export const useStateLegislative = (state) =>
  useQuery({
    queryKey: ['legislative-state', state],
    queryFn: () => apiGet(`/api/v1/legislative/state/${encodeURIComponent(state)}`),
    enabled: !!state,
  });

export const usePibReleases = () =>
  useQuery({
    queryKey: ['pib'],
    queryFn: () => apiGet('/api/v1/pib/releases', { limit: 10 }),
    refetchInterval: 15 * 60 * 1000,
  });

export const useNgoStats = () =>
  useQuery({ queryKey: ['ngo-stats'], queryFn: () => apiGet('/api/v1/ngos/stats') });

export const useNgos = (params, { enabled = true } = {}) =>
  useQuery({
    queryKey: ['ngos', params],
    queryFn: () => apiGet('/api/v1/ngos', params),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useNgoDonations = (params) =>
  useQuery({
    queryKey: ['ngo-donations', params],
    queryFn: () => apiGet('/api/v1/ngo-donations', params),
    placeholderData: keepPreviousData,
  });

export const useNgoDetail = (id) =>
  useQuery({ queryKey: ['ngo', id], queryFn: () => apiGet(`/api/v1/ngos/${id}`), enabled: id != null });

export const useDonorProfile = (id) =>
  useQuery({ queryKey: ['donor', id], queryFn: () => apiGet(`/api/v1/donors/${id}`), enabled: id != null });

export const useDataQuality = () =>
  useQuery({ queryKey: ['data-quality'], queryFn: () => apiGet('/api/v1/data-quality') });

export const useQuestions = (params, { enabled = true } = {}) =>
  useQuery({
    queryKey: ['questions', params],
    queryFn: () => apiGet('/api/v1/questions', params),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useQuestionStats = (lokSabha, { enabled = true } = {}) =>
  useQuery({ queryKey: ['question-stats', lokSabha], queryFn: () => apiGet('/api/v1/questions/stats', { lok_sabha: lokSabha }), enabled });

export const useQuestionMinistries = ({ enabled = true } = {}) =>
  useQuery({ queryKey: ['question-ministries'], queryFn: () => apiGet('/api/v1/questions/ministries'), enabled });

export const useSearch = (q) =>
  useQuery({
    queryKey: ['search', q],
    queryFn: () => apiGet('/api/v1/search', { q }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });

export const usePartyProfile = (id) =>
  useQuery({ queryKey: ['party', id], queryFn: () => apiGet(`/api/v1/parties/${encodeURIComponent(id)}/profile`), enabled: !!id });

export const useBondFlows = (top) =>
  useQuery({ queryKey: ['bond-flows', top], queryFn: () => apiGet('/api/v1/bonds/flows', { top }) });

export const useCandidateParties = (params) =>
  useQuery({ queryKey: ['candidate-parties', params], queryFn: () => apiGet('/api/v1/candidates/parties', params) });

export const useInsights = (lang = 'en') =>
  useQuery({ queryKey: ['insights', lang], queryFn: () => apiGet('/api/v1/insights', { lang }) });

export const useRajyaSabha = () =>
  useQuery({ queryKey: ['rajya-sabha'], queryFn: () => apiGet('/api/v1/rajya-sabha') });

export const useRajyaSabhaMember = (id) =>
  useQuery({ queryKey: ['rajya-sabha', id], queryFn: () => apiGet(`/api/v1/rajya-sabha/${id}`), enabled: id != null });

export const useMpProfile = (id) =>
  useQuery({ queryKey: ['mp', id], queryFn: () => apiGet(`/api/v1/mps/${id}/profile`), enabled: id != null });

export const useNgoStateTotals = () =>
  useQuery({ queryKey: ['ngo-state-totals'], queryFn: () => apiGet('/api/v1/ngos/state-totals') });

export const useLokSabhaSeats = () =>
  useQuery({ queryKey: ['seats-ls-2024'], queryFn: () => apiGet('/api/v1/seats/lok-sabha-2024') });

export const usePartyScoreboard = () =>
  useQuery({ queryKey: ['party-scoreboard'], queryFn: () => apiGet('/api/v1/parties/scoreboard') });

export const useAssetGrowth = (params) =>
  useQuery({ queryKey: ['asset-growth', params], queryFn: () => apiGet('/api/v1/asset-growth', params), placeholderData: keepPreviousData });

export const useAssetGrowthElections = () =>
  useQuery({ queryKey: ['asset-growth-elections'], queryFn: () => apiGet('/api/v1/asset-growth/elections') });

export const useCandidateProfile = (id) =>
  useQuery({ queryKey: ['candidate', id], queryFn: () => apiGet(`/api/v1/candidates/${id}/profile`), enabled: id != null });

export const useLive = (params) =>
  useQuery({ queryKey: ['live', params], queryFn: () => apiGet('/api/v1/live', params), refetchInterval: 5 * 60 * 1000 });

// A news search that didn't run (GDELT busy) says when to ask again; ask then, while the view is open
const retryWhenBusy = (query) => {
  const wait = query.state.data?.retry_in;
  return wait ? Math.min(Math.max(wait, 60), 15 * 60) * 1000 : false;
};

/** Asks the API to search GDELT now for headlines naming an MP, Rajya Sabha member or MLA (at most hourly per member),
 * then reloads that member's headlines if any were added. */
export function useMemberNewsSearch(kind, ref) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['member-news', kind, ref],
    enabled: kind === 'mp' || kind === 'rs' || kind === 'mla',
    staleTime: 60 * 60 * 1000,
    retry: false,
    refetchInterval: retryWhenBusy,
    queryFn: async () => {
      const result = await apiPost('/api/v1/live/member-news', { kind, ref });
      if (result.new_items > 0) {
        queryClient.invalidateQueries({ queryKey: ['live'] });
        queryClient.invalidateQueries({ queryKey: ['live-entity', kind, ref] });
      }
      return result;
    },
  });
}

/** Asks the API to search GDELT now for headlines containing a name anyone typed (at most hourly per name),
 * then reloads headlines if any were added. Read the results with useLive({ q }). */
export function useNewsSearch(q) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['news-search', q],
    enabled: q.trim().length >= 3,
    staleTime: 60 * 60 * 1000,
    retry: false,
    refetchInterval: retryWhenBusy,
    queryFn: async () => {
      const result = await apiPost('/api/v1/live/search-news', { q });
      if (result.new_items > 0) queryClient.invalidateQueries({ queryKey: ['live'] });
      return result;
    },
  });
}

export const useLiveEntity = (kind, ref) =>
  useQuery({ queryKey: ['live-entity', kind, ref], queryFn: () => apiGet('/api/v1/live/entity', { kind, ref }), refetchInterval: 5 * 60 * 1000 });

export const useLiveTrending = (hours = 24) =>
  useQuery({ queryKey: ['live-trending', hours], queryFn: () => apiGet('/api/v1/live/trending', { hours }), refetchInterval: 2 * 60 * 1000 });

export const useLiveStories = (params) =>
  useQuery({ queryKey: ['live-stories', params], queryFn: () => apiGet('/api/v1/live/stories', params), refetchInterval: 2 * 60 * 1000 });

/** Protests and unrest in the news: level against the week before, the widest-carried stories and the states named. */
export const useLiveUnrest = (hours = 24) =>
  useQuery({ queryKey: ['live-unrest', hours], queryFn: () => apiGet('/api/v1/live/unrest', { hours }), refetchInterval: 2 * 60 * 1000 });

/** Keeps the front page's news current: listens for headlines as Raven collects them and reloads stories, people
 * and unrest a few seconds after a batch arrives (the 2-minute refresh still runs if the stream drops). */
export function useLiveUpdates() {
  const client = useQueryClient();
  const [state, setState] = useState({ connected: false, updatedAt: null });
  useEffect(() => {
    let timer = null;
    const reload = () => {
      timer = null;
      ['live-stories', 'live-trending', 'live-unrest'].forEach((k) => client.invalidateQueries({ queryKey: [k] }));
      setState((s) => ({ ...s, updatedAt: Date.now() }));
    };
    const es = new EventSource(apiUrl('/api/v1/live/stream', { after: 0 }));
    es.onopen = () => setState((s) => ({ ...s, connected: true }));
    es.onerror = () => setState((s) => ({ ...s, connected: false }));
    es.addEventListener('item', () => { if (!timer) timer = setTimeout(reload, 5000); });
    return () => { es.close(); if (timer) clearTimeout(timer); };
  }, [client]);
  return state;
}

export const useLiveStates = (hours = 24) =>
  useQuery({ queryKey: ['live-states', hours], queryFn: () => apiGet('/api/v1/live/states', { hours }), refetchInterval: 5 * 60 * 1000 });

export const useLiveSources = () =>
  useQuery({ queryKey: ['live-sources'], queryFn: () => apiGet('/api/v1/live/sources'), refetchInterval: 2 * 60 * 1000 });

/** Whether the API answers. While it doesn't, checks again every 10 s and reloads failed queries once it is back. */
export function useApiStatus() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['api-status'],
    queryFn: async () => {
      const result = await apiGet('/api/v1/health');
      queryClient.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' && q.queryKey[0] !== 'api-status' });
      return result;
    },
    retry: 1,
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === 'error' ? 10000 : false),
  });
}

export const useDonations = (params) =>
  useQuery({ queryKey: ['donations', params], queryFn: () => apiGet('/api/v1/donations', params), placeholderData: keepPreviousData });

/** value, but only after it has stopped changing for `ms` (for search boxes that query the API) */
export function useDebounced(value, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export const useMpActivityStats = () =>
  useQuery({ queryKey: ['mp-activity-stats'], queryFn: () => apiGet('/api/v1/mp-activity/stats') });

export const useMpActivity = (params) =>
  useQuery({ queryKey: ['mp-activity', params], queryFn: () => apiGet('/api/v1/mp-activity', params), placeholderData: keepPreviousData });

/** Each dataset's source, the period it covers (computed from the data) and when Raven last loaded it. */
export const useCoverage = () =>
  useQuery({ queryKey: ['coverage'], queryFn: () => apiGet('/api/v1/coverage'), staleTime: 10 * 60 * 1000 });

export const useParliamentLatest = () =>
  useQuery({ queryKey: ['parliament-latest'], queryFn: () => apiGet('/api/v1/parliament/latest') });

export const useBills = (params) =>
  useQuery({ queryKey: ['bills', params], queryFn: () => apiGet('/api/v1/parliament/bills', params), placeholderData: keepPreviousData });

export const useRsQuestions = (params, { enabled = true } = {}) =>
  useQuery({
    queryKey: ['rs-questions', params],
    queryFn: () => apiGet('/api/v1/rajya-sabha/questions', params),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useRsQuestionStats = (lokSabha, { enabled = true } = {}) =>
  useQuery({
    queryKey: ['rs-question-stats', lokSabha],
    queryFn: () => apiGet('/api/v1/rajya-sabha/questions/stats', { lok_sabha: lokSabha }),
    enabled,
  });

export const useRsQuestionMinistries = ({ enabled = true } = {}) =>
  useQuery({ queryKey: ['rs-question-ministries'], queryFn: () => apiGet('/api/v1/rajya-sabha/questions/ministries'), enabled });

/**
 * Map outlines bundled with the site (public/*.geojson). Phones often drop a request, and without the outline there
 * is no map at all, so try several times. They never change while a page is open, so keep them once loaded.
 */
export const useMapShapes = (file) =>
  useQuery({
    queryKey: ['map-shapes', file],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}${file}`);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${file}`);
      return res.json();
    },
    retry: 4,
    staleTime: Infinity,
    gcTime: Infinity,
    structuralSharing: false,   // large files: comparing copies is wasted work
  });
