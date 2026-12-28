const query = `query SearchJobs($filter: MarketplaceJobPostingsSearchFilter) {
  marketplaceJobPostingsSearch(marketPlaceJobFilter: $filter, searchType: USER_JOBS_SEARCH,
    sortAttributes: [{field: RECENCY}]) {
    edges { node { id title description ciphertext amount { displayValue currency } } }
  }
}`;

export async function upwork(term, request=fetch, env=process.env) {
  const token=env.UPWORK_ACCESS_TOKEN;
  if (!token) throw new Error('未配置 UPWORK_ACCESS_TOKEN');
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
  if (env.UPWORK_TENANT_ID) headers['X-Upwork-API-TenantId']=env.UPWORK_TENANT_ID;
  const response=await request('https://api.upwork.com/graphql',{
    method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(15000),
    body:JSON.stringify({query,variables:{filter:{searchExpression_eq:term,
      pagination_eq:{after:'0',first:20}}}})
  });
  if (!response.ok) throw new Error('Upwork HTTP '+response.status);
  const data=await response.json();
  const edges=data.data?.marketplaceJobPostingsSearch?.edges;
  if (data.errors?.length || !Array.isArray(edges)) throw new Error('Upwork GraphQL 查询失败');
  return edges.flatMap(edge=>{
    const job=edge?.node;
    if (!job || typeof job.id!=='string' || !/^\d+$/.test(job.id) ||
        !/^~?[a-zA-Z0-9]+$/.test(job.ciphertext || '') || typeof job.title!=='string') return [];
    return [{id:'upwork:'+job.id,title:job.title,description:job.description || '',
      url:'https://www.upwork.com/jobs/~'+job.ciphertext.replace(/^~/,''),
      budget:job.amount ?? {}}];
  });
}
