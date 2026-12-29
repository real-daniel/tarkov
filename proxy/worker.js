export default {
  async fetch(request) {
    const url = new URL(request.url);
    url.host = "raidkit-tarkov.achilliesftw.workers.dev";
    url.protocol = "https:";
    return fetch(new Request(url, request), { redirect: "manual" });
  },
};
