(() => {
  const params = new URLSearchParams(location.search);
  const scenario = params.get('scenario');
  const section = params.get('view');
  const ptw = params.get('ptw');
  if (params.get('embed') === 'twin') {
    document.body.classList.add('twin-embed');
    showView('twin');
  } else if (SCENARIOS.some(item => item.id === scenario)) {
    runScenario(scenario);
  } else if (['twin','solutions','permits','reauth','history','demo'].includes(section)) {
    showView(section);
  }
  if (ptw) {
    const permit = PERMITS.find(p => p.no === ptw);
    if (permit) openPermit(permit.id);
  }
})();
