// ============================================================
// 19. Ontology: Object Type & Link Type
// ============================================================

ObjectTypeDecl
  = "object_type"i !IdentPart __ ref:NodeRef WS "{" WS entries:ObjectTypeEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "objectType",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

ObjectTypeEntryList
  = head:ObjectTypeEntry tail:(StmtSep item:ObjectTypeEntry { return item; })* {
      return [head, ...tail];
    }

ObjectTypeEntry
  = ColorEntry
  / "pk"i !IdentPart _ ":" _ column:ColName {
      return { kind: "pk", column, loc: makeLoc(location()) };
    }
  / "title"i !IdentPart _ ":" _ column:ColName {
      return { kind: "title", column, loc: makeLoc(location()) };
    }
  / "properties"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "properties", columns, loc: makeLoc(location()) };
    }
  / "name"i !IdentPart _ ":" _ value:ColName {
      return { kind: "name", value, loc: makeLoc(location()) };
    }
  / "link"i !IdentPart __ name:ColName _ ":" _ foreignKey:ColName __ "to"i !IdentPart __ targetObjectType:ColName {
      return {
        kind: "link",
        name,
        foreignKey,
        targetObjectType,
        loc: makeLoc(location()),
      };
    }

LinkTypeDecl
  = "link_type"i !IdentPart __ ref:NodeRef WS "{" WS entries:LinkTypeEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "linkType",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

LinkTypeEntryList
  = head:LinkTypeEntry tail:(StmtSep item:LinkTypeEntry { return item; })* {
      return [head, ...tail];
    }

LinkTypeEntry
  = ColorEntry
  / "from"i !IdentPart _ ":" _ obj:NodeRef _ "." _ key:ColName {
      return { kind: "from", objectType: obj.name, key, loc: makeLoc(location()) };
    }
  / "to"i !IdentPart _ ":" _ obj:NodeRef _ "." _ key:ColName {
      return { kind: "to", objectType: obj.name, key, loc: makeLoc(location()) };
    }
  / "name"i !IdentPart _ ":" _ value:ColName {
      return { kind: "name", value, loc: makeLoc(location()) };
    }
