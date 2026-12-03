# Prometheus metrics

Set a randomly generated `METRICS_TOKEN` in the Next.js server environment to
enable metrics. For local development, set it in `.env.local` and restart the
server. Prometheus sends that token as `Authorization: Bearer <token>` to
`GET /metrics`. The endpoint returns `404` with no token configured and `401`
when the supplied token is missing or incorrect.

## What the traffic counts mean

| Metric | Meaning |
| --- | --- |
| `knfolio_sessions_total{page}` | Anonymous browser-tab sessions, grouped by the first page viewed. A new session starts on the tab's first view or on its next view after 30 minutes without a page view. |
| `knfolio_page_views_total{page}` | Visible loads and in-site navigations to the five portfolio pages, including refreshes. |
| `knfolio_contact_requests_total{status}` | Contact form API responses grouped into successful (`2xx`), rejected (`4xx`), and failed (`5xx`). |
| `process_cpu_seconds_total`, `process_resident_memory_bytes`, `nodejs_heap_size_used_bytes`, `process_start_time_seconds` | CPU time, resident memory, JavaScript heap usage, and process start time per instance. |

Use sessions as an estimate of reach. One person can start multiple sessions or
use multiple tabs. The browser keeps a timestamp in `sessionStorage` and reports
only a fixed portfolio path and whether a session started. Metrics contain no
visitor identifiers, query strings, contact details, or cookies. JavaScript-free
visits and blocked requests are missed, and browsers with storage disabled count
only toward page views. Automated browsers that run the script can count too.
Prometheus scrapes, asset requests, prefetches, and Kubernetes health probes do
not count as page views.

## Local scrape

With the app running, open the portfolio in a browser, then scrape from a shell
with the same token set:

```powershell
curl.exe -fsS -H "Authorization: Bearer $env:METRICS_TOKEN" http://127.0.0.1:3000/metrics
```

The [production preview script](../scripts/verify-preview.mjs) also checks the
metrics endpoint when the preview server and the script share `METRICS_TOKEN`.

To have a local Prometheus instance scrape continuously, put the token in a
file readable by Prometheus and add this job:

```yaml
scrape_configs:
  - job_name: knfolio
    metrics_path: /metrics
    authorization:
      credentials_file: /path/to/knfolio-metrics-token
    static_configs:
      - targets: ['127.0.0.1:3000']
```

Use an address reachable from Prometheus if it runs in a container or on a
different host. Scrape options are described in the [Prometheus configuration reference](https://prometheus.io/docs/prometheus/latest/configuration/configuration/).

## CyroStack Kubernetes scrape

The app chart and Prometheus configuration live in the separate CyroStack
repository. After selecting an image that includes metrics:

1. Provide `METRICS_TOKEN` from a Secret in the `folio` namespace and reference
   its key in the `fullstack` container's environment in `portfolio/knfolio-chart`.
2. Provide the same token in a Secret named `knfolio-metrics` in the `monitoring`
   namespace under the key `token`. Merge this mount into the Prometheus
   HelmRelease values in `clusters/home/apps/monitoring/prometheus/helmrelease.yaml`:

   ```yaml
   server:
     extraSecretMounts:
       - name: knfolio-metrics
         secretName: knfolio-metrics
         mountPath: /etc/prometheus/knfolio
         readOnly: true
   ```

3. Append the job below to the `extraScrapeConfigs` block in
   `clusters/home/apps/monitoring/prometheus/scrape-configs.yaml`. Discover each
   app pod directly because the counters live in each Node.js process and reset
   on restart. A scrape through the load-balanced Service could read a different
   pod each time.

   ```yaml
   - job_name: knfolio
     metrics_path: /metrics
     authorization:
       credentials_file: /etc/prometheus/knfolio/token
     kubernetes_sd_configs:
       - role: pod
         namespaces:
           names: [folio]
     relabel_configs:
       - source_labels: [__meta_kubernetes_pod_label_app, __meta_kubernetes_pod_container_name, __meta_kubernetes_pod_container_port_number, __meta_kubernetes_pod_ready]
         action: keep
         regex: 'knfolio;fullstack;3000;true'
   ```

4. Verify that Prometheus lists each ready replica as **UP** for the `knfolio`
   job. Open the public portfolio in a browser and wait for the next scrape
   before checking the counters.

## Grafana queries

| Panel | PromQL |
| --- | --- |
| Sessions in the selected time range | `sum(increase(knfolio_sessions_total{job="knfolio"}[$__range]))` |
| Page views by page | `sum by (page) (increase(knfolio_page_views_total{job="knfolio"}[$__range]))` |
| Session starts by landing page | `sum by (page) (increase(knfolio_sessions_total{job="knfolio"}[$__range]))` |
| Contact form outcomes | `sum by (status) (increase(knfolio_contact_requests_total{job="knfolio"}[$__range]))` |
| Resident memory by replica | `process_resident_memory_bytes{job="knfolio"}` |
| App scrape health | `up{job="knfolio"}` |

Use **Instant** queries for totals over the selected Grafana range. In
Prometheus, replace `$__range` with a duration such as `24h`.
`increase()` accounts for resets and can return fractional estimates because it
extrapolates to the edges of the range. History starts with the first successful
scrapes and follows your Prometheus retention settings. See the [PromQL function reference](https://prometheus.io/docs/prometheus/latest/querying/functions/#increase).
