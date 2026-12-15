// ============================================================
// Topology / Edges
// ============================================================

EdgeChain
  = head:EdgeEndpoint tail:(_ "to"i !IdentPart _ ep:EdgeEndpoint { return ep; })+ {
      return {
        type: "EdgeChain",
        endpoints: [head, ...tail],
        loc: makeLoc(location()),
      };
    }

EdgeEndpoint
  = ref:NodeRef port:(_ "." _ p:PortToken { return p; })? {
      return {
        type: "EdgeEndpoint",
        ref,
        port: port ? port.name : null,
        portLoc: port ? port.loc : null,
        loc: makeLoc(location()),
      };
    }

PortToken
  = name:Identifier {
      return { name, loc: makeLoc(location()) };
    }
