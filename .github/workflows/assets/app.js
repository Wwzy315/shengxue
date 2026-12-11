/* 升学中心 AI · 原型交互
   纯静态实现：无需服务器，双击 index.html 即可打开。
   数据来自 assets/data.js；AI 回答基于资料库关键词检索（离线模拟，不调用外部 API）。 */
(function () {
  "use strict";

  var A = window.ACADEMY;
  var CATS = window.CATEGORIES;
  var ARTS = window.ARTICLES;

  /* ---------------- 基础工具 ---------------- */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("msa_" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("msa_" + k, JSON.stringify(v)); } catch (e) {} }
  };

  var BANDS = ["G9-G10", "G11-G12"];
  function getBand() {
    var b = store.get("band", "G9-G10");
    return BANDS.indexOf(b) >= 0 ? b : "G9-G10";
  }
  function gradeInBand(g, band) {
    if (g === "all") return true;
    var list = Array.isArray(g) ? g : [g];
    return band === "G9-G10" ? list.indexOf("G9") >= 0 || list.indexOf("G10") >= 0
                             : list.indexOf("G11") >= 0 || list.indexOf("G12") >= 0;
  }
  function gradeLabel(g) {
    if (g === "all") return "全年级";
    return (Array.isArray(g) ? g : [g]).join(" / ");
  }

  /* ---------------- 分类树 ---------------- */
  var catById = {};
  CATS.forEach(function (c) { catById[c.id] = c; });
  function childrenOf(id) { return CATS.filter(function (c) { return c.parent === id; }); }
  function descendants(id) {
    var set = {}, stack = [id];
    while (stack.length) {
      var cur = stack.pop();
      if (set[cur]) continue;
      set[cur] = true;
      childrenOf(cur).forEach(function (c) { stack.push(c.id); });
    }
    return set;
  }
  function catTrail(id) {
    var trail = [], cur = catById[id], guard = 0;
    while (cur && guard++ < 20) { trail.unshift(cur); cur = catById[cur.parent]; }
    return trail;
  }
  function articlesIn(catId) {
    var set = descendants(catId);
    return ARTS.filter(function (a) { return set[a.cat]; });
  }

  /* ---------------- 文本索引与检索 ---------------- */
  var STOP = ("什么 怎么 如何 需要 可以 我们 这个 那个 是否 一般 现在 请问 一下 的话 还是 就是 有没有 哪些 多少 多久 时候 比较 " +
    "一些 知道 想问 问一下 然后 但是 因为 所以 如果 应该 可能 什么样 怎么样 为什么 哪一 一个 这种 那种 以及 还有 关于 对于 自己 " +
    "孩子 学生 学校 老师 今年 明年 之前 之后 左右 大概 具体 主要 平时 一直 已经 还在 有没有 怎么 问题 情况 方面 相关").split(/\s+/);
  var STOP_SET = {};
  STOP.forEach(function (s) { if (s) STOP_SET[s] = 1; });

  var ALIASES = [
    [/美本|美高|美国|usa|u\.s\./i, ["美国"]],
    [/英本|英国|ucas|a-?level/i, ["英国"]],
    [/加本|加拿大|sfu|ubc/i, ["加拿大"]],
    [/澳洲|澳大利亚|澳本/i, ["澳大利亚"]],
    [/新西兰/i, ["新西兰"]],
    [/港校|香港|hk/i, ["香港"]],
    [/日本|eju|留考/i, ["日本"]],
    [/韩国|topik/i, ["韩国"]],
    [/新加坡|nus|ntu/i, ["新加坡"]],
    [/荷兰|hbo|wo/i, ["荷兰"]],
    [/德国|aps|testdaf/i, ["德国"]],
    [/瑞士|法国|意大利|北欧/i, ["欧洲"]],
    [/标化|sat|act\b/i, ["SAT", "标化"]],
    [/托福|雅思|语言成绩|语言考试|toefl|ielts/i, ["语言", "托福"]],
    [/选校|定校|择校|分校|保底|冲刺/i, ["选校"]],
    [/文书|ps\b|personal statement|补充文书/i, ["文书"]],
    [/推荐信|推荐人/i, ["推荐信"]],
    [/活动|课外|社团|领导力/i, ["活动"]],
    [/竞赛|比赛|奥赛/i, ["竞赛"]],
    [/夏校|暑期|summer school/i, ["夏校"]],
    [/费用|学费|预算|花多少钱|奖学金|资金/i, ["费用", "奖学金"]],
    [/截止|deadline|ddl|什么时候交/i, ["截止", "时间线"]],
    [/时间线|时间表|规划|节奏|安排|timeline/i, ["时间线", "节奏"]],
    [/专业|方向|选专业|major/i, ["专业"]],
    [/面试|interview/i, ["面试"]],
    [/签证|visa|i-?20|cas/i, ["签证"]],
    [/成绩单|gpa|绩点|在读证明/i, ["成绩单", "GPA"]],
    [/中介|机构|顾问/i, ["中介"]],
    [/家长|父母|妈妈|爸爸/i, ["家长"]],
    [/材料|要交什么|准备什么/i, ["材料"]],
    [/排名|qs|us news|usnews/i, ["排名", "选校"]],
    [/早申|ed\b|ea\b|常规轮|rd\b/i, ["早申"]],
    [/课程|选课|ap\b|ib\b/i, ["课程", "AP"]],
    [/初三|九年级|9年级/i, ["G9"]],
    [/高一|十年级|10年级/i, ["G10"]],
    [/高二|十一年级|11年级/i, ["G11"]],
    [/高三|十二年级|12年级/i, ["G12"]],
    [/怎么选|如何选|选哪|哪个学校|哪所学校/i, ["选校"]]
  ];

  function normalize(s) {
    return String(s || "").toLowerCase()
      .replace(/[\u3000]/g, " ")
      .replace(/[，。？！、；：""''（）()《》【】\[\],.!?;:/\\|~`@#$%^&*+=_\-]/g, " ")
      .replace(/\s+/g, " ").trim();
  }

  function queryTokens(q) {
    var norm = normalize(q), tokens = [], seen = {};
    function add(t) {
      if (!t || t.length < 2 || STOP_SET[t] || seen[t]) return;
      seen[t] = 1; tokens.push(t);
    }
    var re = /[a-z0-9]+|[\u4e00-\u9fa5]+/g, m;
    while ((m = re.exec(norm))) {
      var seg = m[0];
      if (/^[a-z0-9]+$/.test(seg)) { add(seg); continue; }
      var chars = seg.split("");
      if (chars.length === 1) continue;
      for (var i = 0; i < chars.length - 1; i++) add(chars[i] + chars[i + 1]);
    }
    ALIASES.forEach(function (pair) {
      if (pair[0].test(q)) pair[1].forEach(function (t) { add(t.toLowerCase()); });
    });
    return tokens;
  }

  function bodyText(a) {
    var out = [];
    (a.body || []).forEach(function (sec) {
      if (sec.h) out.push(sec.h);
      if (sec.p) out.push(sec.p);
      if (sec.ul) out.push(sec.ul.join(" "));
      if (sec.note) out.push(sec.note);
    });
    return out.join(" ");
  }

  var DOCS = ARTS.map(function (a) {
    return {
      a: a,
      title: a.title.toLowerCase(),
      tags: a.tags.join(" ").toLowerCase(),
      summary: a.summary.toLowerCase(),
      kp: a.keyPoints.join(" ").toLowerCase(),
      body: bodyText(a).toLowerCase()
    };
  });

  function count(text, t) {
    if (!t) return 0;
    var n = 0, i = 0;
    while ((i = text.indexOf(t, i)) !== -1) { n++; i += t.length; }
    return n;
  }

  // 逆文档频率：越少见的词权重越高，避免「本科」「申请」这类高频词把不相关条目顶上来
  var DF = {}, TOTAL = DOCS.length;
  function dfOf(t) {
    if (DF[t] != null) return DF[t];
    var df = 0;
    DOCS.forEach(function (d) {
      if (d.title.indexOf(t) >= 0 || d.tags.indexOf(t) >= 0 || d.summary.indexOf(t) >= 0 ||
          d.kp.indexOf(t) >= 0 || d.body.indexOf(t) >= 0) df++;
    });
    DF[t] = df;
    return df;
  }
  function idf(t) {
    return Math.log(1 + TOTAL / Math.max(1, dfOf(t)));
  }

  function scoreDoc(doc, tokens) {
    var score = 0, hits = 0;
    tokens.forEach(function (t) {
      var ct = count(doc.title, t), cg = count(doc.tags, t), cs = count(doc.summary, t),
          ck = count(doc.kp, t), cb = count(doc.body, t);
      var base = ct * 9 + cg * 5 + cs * 2.5 + ck * 2 + Math.min(cb, 3);
      if (base > 0) { hits++; score += base * idf(t); }
    });
    return { score: score, hits: hits, coverage: tokens.length ? hits / tokens.length : 0 };
  }

  function rank(q, opts) {
    opts = opts || {};
    var tokens = queryTokens(q);
    if (!tokens.length) return [];
    var qCountries = countriesIn(q + " " + tokens.join(" "));
    var pool = DOCS.filter(function (d) {
      if (opts.cat && !descendants(opts.cat)[d.a.cat]) return false;
      if (opts.band && !gradeInBand(d.a.grade, opts.band)) return false;
      return true;
    });
    var scored = pool.map(function (d) {
      var r = scoreDoc(d, tokens);
      // 问的是某个国家时，标题/标签指向其他国家的条目几乎不可能是答案
      if (qCountries.length) {
        var dCountries = countriesIn((d.a.title + " " + d.a.tags.join(" ")).toLowerCase());
        if (dCountries.length && !dCountries.some(function (c) { return qCountries.indexOf(c) >= 0; })) {
          r.score *= 0.12;
        }
      }
      // 年级/国家偏好轻微加权
      if (opts.grade && d.a.grade !== "all" && (Array.isArray(d.a.grade) ? d.a.grade : [d.a.grade]).indexOf(opts.grade) >= 0) r.score += 6;
      return { doc: d, score: r.score, hits: r.hits, coverage: r.coverage };
    }).filter(function (r) { return r.score > 0; });
    scored.sort(function (x, y) { return y.score - x.score; });
    return scored;
  }

  var COUNTRY_WORDS = ["美国", "英国", "加拿大", "澳大利亚", "新西兰", "香港", "日本", "韩国", "新加坡", "荷兰", "德国", "瑞士", "法国", "意大利"];
  function countriesIn(text) {
    return COUNTRY_WORDS.filter(function (c) { return String(text).indexOf(c) >= 0; });
  }

  function topMatches(q, opts, n) {
    var list = rank(q, opts).filter(function (r) {
      return (r.score >= 18 && r.hits >= 2) || (r.score >= 35 && r.hits >= 1) || (r.coverage >= 0.5 && r.score >= 12);
    });
    if (!list.length) return [];
    var top = list[0], out = [top];
    for (var i = 1; i < list.length && out.length < (n || 2); i++) {
      var r = list[i];
      if (r.score >= top.score * 0.4 && r.hits >= 2) out.push(r);
    }
    return out;
  }

  /* ---------------- 公共头尾 ---------------- */
  var LOGO = '<svg class="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">' +
    '<circle cx="32" cy="32" r="25.5" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M31 6.8c15 2 25 13 24 26-1 12-10 22-23 23C19 57 8 48 8 35 8 21 18 8 31 6.8Z" stroke="currentColor" stroke-width="1.1" opacity=".45"/>' +
    '<path d="M21 41c-4.5-6.5-2.5-15 5-19 4.5-2.3 9-2 12 .5 4 3.4 3 9-.5 12-4 3.5-9.5 2-11.5 6-1 2 .2 5 3 6" stroke="currentColor" stroke-width="1.5"/>' +
    '<circle cx="44.5" cy="41" r="5.2" fill="#c8322b"/>' +
    '<circle cx="25.5" cy="23.5" r="4.4" fill="#5c2e1f"/>' +
    '<circle cx="41" cy="21.5" r="3.4" fill="#bcd8ee"/>' +
    '</svg>';

  var NAV = [
    { href: "index.html", label: "首页", page: "home" },
    { href: "agent.html", label: "升学助手", page: "agent" },
    { href: "library.html", label: "资料库", page: "library" }
  ];

  function icon(kind) {
    if (kind === "home") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 4l8 7.5"/><path d="M6.5 10v9.5h11V10"/></svg>';
    if (kind === "chat") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12.5c0 4-3.6 7-8 7-1 0-2-.15-2.9-.45L4 21l1.3-3.7C4.1 16.1 3.5 14.4 3.5 12.5c0-4 3.6-7 8-7s8.5 3 8.5 7Z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h5l2 3h7v12H5z"/><path d="M9.5 12.5h5"/><path d="M12 10v5"/></svg>';
  }

  function renderHeader(active) {
    var band = getBand();
    var navHtml = NAV.map(function (n) {
      return '<a href="' + n.href + '"' + (n.page === active ? ' class="on" aria-current="page"' : "") + '>' + n.label + '</a>';
    }).join("");
    var tabHtml = NAV.map(function (n) {
      return '<a href="' + n.href + '"' + (n.page === active ? ' class="on"' : "") + '>' + icon(n.page) + '<span>' + n.label + '</span></a>';
    }).join("");
    return '<header class="site-head"><div class="wrap">' +
      '<a class="brand" href="index.html">' + LOGO +
      '<span class="brand-text"><b>升学中心 AI</b><span>Moonshot Academy</span></span></a>' +
      '<nav class="nav">' + navHtml + '</nav>' +
      '<div class="band-switch" role="group" aria-label="学段切换">' +
      BANDS.map(function (b) {
        return '<button type="button" data-band="' + b + '"' + (b === band ? ' class="on"' : "") + '>' + b.replace("-", "–") + '</button>';
      }).join("") +
      '</div></div></header><nav class="tabbar" aria-label="底部导航">' + tabHtml + '</nav>';
  }

  function renderFooter() {
    var contacts = Object.keys(A.contacts).map(function (g) {
      var c = A.contacts[g];
      return '<li><strong>' + g + '</strong> · ' + (c.email
        ? esc(c.name) + '<br><a href="mailto:' + c.email + '">' + esc(c.email) + '</a>'
        : "直接联系你的升学老师") + '</li>';
    }).join("");
    return '<footer class="site-foot"><div class="wrap"><div class="foot-grid">' +
      '<div><h4>升学中心 AI</h4><p>' + esc(A.school) + '<br>资料更新于 ' + esc(A.dataUpdated) + ' · ' + esc(A.applySeason) + '</p>' +
      '<p style="color:#8a8275;font-size:12px;margin-top:10px">原型演示版：内容为示例占位，正式上线前由升学中心老师核实替换。不收集学生个人信息，不要求登录。</p></div>' +
      '<div><h4>升学联系人</h4><ul>' + contacts + '</ul></div>' +
      '<div><h4>快速入口</h4><ul><li><a href="index.html">首页</a></li><li><a href="agent.html">升学助手</a></li><li><a href="library.html">资料库</a></li>' +
      '<li><a href="library.html?cat=msa">26–27 MSA 申请指南</a></li></ul></div>' +
      '</div><div class="foot-bottom"><span>© ' + new Date().getFullYear() + ' 探月学校升学中心</span><span>内容编辑权限仅限升学中心指定人员</span><span>信息以院校官网为准</span></div></div></footer>';
  }

  function mount(active) {
    document.body.insertAdjacentHTML("afterbegin", renderHeader(active));
    document.body.insertAdjacentHTML("beforeend", renderFooter());
    bindBandSwitch();
  }

  function bindBandSwitch() {
    $$(".band-switch button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var b = btn.getAttribute("data-band");
        if (b === getBand()) return;
        store.set("band", b);
        $$(".band-switch button").forEach(function (x) {
          x.classList.toggle("on", x.getAttribute("data-band") === b);
        });
        document.dispatchEvent(new CustomEvent("bandchange", { detail: b }));
      });
    });
  }

  /* ---------------- 卡片 ---------------- */
  function articleCard(a) {
    var cat = catById[a.cat];
    return '<a class="art-card" href="article.html?id=' + encodeURIComponent(a.id) + '">' +
      '<div class="top"><span class="cat-tag">' + esc(cat ? cat.title : "") + '</span></div>' +
      '<h3>' + esc(a.title) + '</h3><p>' + esc(a.summary) + '</p>' +
      '<div class="meta"><span class="badge">' + esc(gradeLabel(a.grade)) + '</span><span>更新 ' + esc(a.updated) + '</span></div></a>';
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------------- 首页 ---------------- */
  function initHome() {
    var recWrap = $("#recGrid"), stageWrap = $("#stageArea"), chipWrap = $("#heroChips"), libCloud = $("#catCloud");
    var lastRecs = [];

    function renderStage() {
      var band = getBand(), plan = window.STAGE_PLANS[band];
      var html = '<div class="stage-bar"><b>' + esc(plan.title) + '</b><span>' + esc(plan.desc) + '</span></div>';
      html += '<div class="plans">' + plan.cards.map(function (c, i) {
        return '<a class="plan" href="article.html?id=' + encodeURIComponent(c.article) + '">' +
          '<span class="idx">0' + (i + 1) + '</span><h3>' + esc(c.title) + '</h3><p>' + esc(c.desc) + '</p>' +
          '<span class="go">→</span></a>';
      }).join("") + '</div>';
      if (plan.timeline) {
        html += '<div style="margin-top:22px"><div class="timeline">' + plan.timeline.map(function (t) {
          return '<div class="tl-item"><div class="when">' + esc(t.when) + '</div><div class="what">' + esc(t.what) + '</div></div>';
        }).join("") + '</div><div class="tl-foot">示意时间线 · 具体日期以《26–27 MSA 申请指南》与各校官网为准</div></div>';
      }
      stageWrap.innerHTML = html;
    }

    function renderRecs() {
      var band = getBand();
      var pool = ARTS.filter(function (a) { return gradeInBand(a.grade, band); });
      var picks = shuffle(pool).slice(0, 3);
      lastRecs = picks;
      recWrap.innerHTML = picks.map(function (a) {
        var cat = catById[a.cat];
        return '<a class="rec-card" href="article.html?id=' + encodeURIComponent(a.id) + '">' +
          '<span class="cat">' + esc(cat ? cat.title : "") + '</span>' +
          '<h3>' + esc(a.title) + '</h3><p>' + esc(a.summary) + '</p>' +
          '<div class="meta"><span class="badge">' + esc(gradeLabel(a.grade)) + '</span><span>更新 ' + esc(a.updated) + '</span></div></a>';
      }).join("");
    }

    function renderChips() {
      var qs = window.SUGGESTED[getBand()] || [];
      chipWrap.innerHTML = qs.map(function (q) {
        return '<a class="chip" href="agent.html?q=' + encodeURIComponent(q) + '">' + esc(q) + '</a>';
      }).join("");
    }

    function renderCloud() {
      libCloud.innerHTML = CATS.filter(function (c) { return !c.parent; }).map(function (c) {
        return '<a href="library.html?cat=' + encodeURIComponent(c.id) + '">' + esc(c.title) +
          '<span>' + articlesIn(c.id).length + '</span></a>';
      }).join("");
    }

    var askForm = $("#heroAsk");
    if (askForm) {
      askForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var v = $("#heroInput").value.trim();
        location.href = "agent.html" + (v ? "?q=" + encodeURIComponent(v) : "");
      });
    }
    var refresh = $("#refreshRecs");
    if (refresh) refresh.addEventListener("click", renderRecs);

    document.addEventListener("bandchange", function () { renderStage(); renderRecs(); renderChips(); });
    renderStage(); renderRecs(); renderChips(); renderCloud();
  }

  /* ---------------- 资料库 ---------------- */
  function initLibrary() {
    var params = new URLSearchParams(location.search);
    var state = {
      cat: params.get("cat") || "",
      q: params.get("q") || "",
      band: params.get("band") || ""
    };

    var treeEl = $("#tree"), listEl = $("#libList"), crumbEl = $("#crumbs"),
        countEl = $("#libCount"), searchEl = $("#libSearch"), emptyEl = $("#libEmpty");

    function syncURL() {
      var p = [];
      if (state.cat) p.push("cat=" + encodeURIComponent(state.cat));
      if (state.q) p.push("q=" + encodeURIComponent(state.q));
      if (state.band) p.push("band=" + encodeURIComponent(state.band));
      // 用完整 pathname 回写，file:// 下刷新也不会丢失页面
      try {
        history.replaceState(null, "", location.pathname + (p.length ? "?" + p.join("&") : ""));
      } catch (e) {}
    }

    function treeHtml() {
      function node(c) {
        var kids = childrenOf(c.id);
        var n = articlesIn(c.id).length;
        var active = state.cat === c.id;
        var open = state.cat ? !!descendants(state.cat)[c.id] : false;
        var link = '<a href="#" data-cat="' + c.id + '" class="' + (active ? "on" : "") + (open ? " open" : "") + '">' +
          esc(c.title) + '<span class="n">' + n + '</span>' +
          (kids.length ? '<span class="caret" aria-hidden="true">▶</span>' : "") + '</a>';
        var sub = kids.length
          ? '<ul' + (open ? "" : ' style="display:none"') + '>' + kids.map(node).join("") + '</ul>'
          : "";
        return '<li>' + link + sub + '</li>';
      }
      var roots = CATS.filter(function (c) { return !c.parent; });
      return '<ul class="tree">' + roots.map(node).join("") + '</ul>';
    }

    function renderTree() {
      treeEl.innerHTML = treeHtml();
      $$("[data-cat]", treeEl).forEach(function (a) {
        a.addEventListener("click", function (e) {
          e.preventDefault();
          var id = a.getAttribute("data-cat");
          state.cat = state.cat === id ? "" : id;
          state.q = ""; searchEl.value = "";
          syncURL(); renderAll();
        });
      });
    }

    function renderList() {
      var res;
      if (state.q.trim()) {
        res = rank(state.q, { cat: state.cat || null, band: state.band || null }).map(function (r) { return r.doc.a; });
      } else {
        var pool = state.cat ? articlesIn(state.cat) : ARTS.slice();
        res = pool.filter(function (a) { return !state.band || gradeInBand(a.grade, state.band); });
        res.sort(function (x, y) { return y.updated.localeCompare(x.updated); });
      }

      var trail = state.cat ? catTrail(state.cat) : [];
      var crumb = '<a href="index.html">首页</a><span class="sep">›</span><a href="library.html">资料库</a>';
      trail.forEach(function (c, i) {
        crumb += '<span class="sep">›</span>' + (i === trail.length - 1
          ? '<b>' + esc(c.title) + '</b>'
          : '<a href="#" data-cat="' + c.id + '">' + esc(c.title) + '</a>');
      });
      if (state.q.trim()) crumb += '<span class="sep">›</span><b>搜索「' + esc(state.q) + '」</b>';
      crumbEl.innerHTML = crumb;
      $$("[data-cat]", crumbEl).forEach(function (a) {
        a.addEventListener("click", function (e) {
          e.preventDefault(); state.cat = a.getAttribute("data-cat"); state.q = ""; searchEl.value = ""; syncURL(); renderAll();
        });
      });

      countEl.textContent = res.length ? "共 " + res.length + " 条内容" : "";
      emptyEl.style.display = res.length ? "none" : "block";
      listEl.innerHTML = res.map(articleCard).join("");
    }

    function renderAll() { renderTree(); renderList(); }

    searchEl.value = state.q;
    var timer;
    searchEl.addEventListener("input", function () {
      state.q = searchEl.value;
      clearTimeout(timer);
      timer = setTimeout(function () { syncURL(); renderList(); renderTree(); }, 180);
    });

    $$("[data-band]", $("#libBand")).forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-band") === state.band);
      b.addEventListener("click", function () {
        state.band = b.getAttribute("data-band");
        $$("[data-band]", $("#libBand")).forEach(function (x) { x.classList.toggle("on", x === b); });
        syncURL(); renderList();
      });
    });

    renderAll();
  }

  /* ---------------- 文章 ---------------- */
  function initArticle() {
    var params = new URLSearchParams(location.search);
    var id = params.get("id") || (ARTS[0] && ARTS[0].id);
    var a = ARTS.filter(function (x) { return x.id === id; })[0];
    if (!a) {
      $("#article").innerHTML = '<div class="empty"><b>没有找到这篇内容</b>它可能已被移动或删除。<p style="margin-top:14px"><a class="btn btn-primary btn-sm" href="library.html">返回资料库</a></p></div>';
      return;
    }
    document.title = a.title + " · 升学中心 AI";
    var cat = catById[a.cat];
    var trail = catTrail(a.cat);

    var crumb = '<a href="index.html">首页</a><span class="sep">›</span><a href="library.html">资料库</a>';
    trail.forEach(function (c, i) {
      crumb += '<span class="sep">›</span>' + (i === trail.length - 1
        ? '<b>' + esc(c.title) + '</b>'
        : '<a href="library.html?cat=' + encodeURIComponent(c.id) + '">' + esc(c.title) + '</a>');
    });

    var bodyHtml = (a.body || []).map(function (sec) {
      var h = sec.h ? "<h2>" + esc(sec.h) + "</h2>" : "";
      var p = sec.p ? "<p>" + esc(sec.p) + "</p>" : "";
      var ul = sec.ul ? "<ul>" + sec.ul.map(function (li) { return "<li>" + esc(li) + "</li>"; }).join("") + "</ul>" : "";
      var note = sec.note ? '<div class="article-note">' + esc(sec.note) + "</div>" : "";
      return h + p + ul + note;
    }).join("");

    var related = ARTS.filter(function (x) {
      return x.id !== a.id && (x.cat === a.cat || x.tags.some(function (t) { return a.tags.indexOf(t) >= 0; }));
    }).slice(0, 4);
    if (related.length < 2) {
      ARTS.forEach(function (x) { if (related.length < 4 && x.id !== a.id && related.indexOf(x) < 0) related.push(x); });
    }

    var html =
      '<div class="crumbs">' + crumb + '</div>' +
      '<div class="article-head">' +
      '<div class="article-meta"><span class="badge red">' + esc(cat ? cat.title : "") + '</span>' +
      '<span class="badge">' + esc(gradeLabel(a.grade)) + '</span>' +
      '<span class="dot"></span><span>更新于 ' + esc(a.updated) + '</span>' +
      '<span class="dot"></span><span>适用 ' + esc(a.year) + '</span></div>' +
      '<h1>' + esc(a.title) + '</h1>' +
      '<p class="article-lead">' + esc(a.summary) + '</p></div>' +
      '<div class="notice"><span>ⓘ</span><div><b>原型示例内容：</b>' + esc(A.notice) +
      ' 涉及日期、费用与政策的信息请以院校官网与升学中心通知为准。</div></div>' +
      '<div class="article-body">' + bodyHtml + '</div>' +
      '<div class="key-box"><h3>重点速览</h3><ul>' + a.keyPoints.map(function (k) { return "<li>" + esc(k) + "</li>"; }).join("") + '</ul></div>' +
      '<div class="article-cta"><div><h3>还有问题？直接问升学助手</h3><p>回答会附上资料库来源，可点回去继续看。</p></div>' +
      '<a class="btn btn-ghost" href="agent.html?q=' + encodeURIComponent("关于《" + a.title + "》，我还有一些疑问") + '">去提问 →</a></div>' +
      '<div class="related"><h3>相关内容</h3><div class="related-list">' +
      related.map(function (x) { return '<a href="article.html?id=' + encodeURIComponent(x.id) + '">' + esc(x.title) + '</a>'; }).join("") +
      '</div></div>';

    $("#article").innerHTML = html;
    $("#article").className = "article-wrap";
  }

  /* ---------------- 升学助手 ---------------- */
  function initAgent() {
    var params = new URLSearchParams(location.search);
    var band = getBand();
    var state = {
      grade: store.get("grade", "") || "",
      country: store.get("country", "") || ""
    };

    var scroll = $("#chatScroll"), form = $("#composer"), input = $("#composerInput"),
        suggestWrap = $("#suggestWrap"), gradeSel = $("#gradeSel"), countrySel = $("#countrySel");

    gradeSel.value = state.grade;
    countrySel.value = state.country;

    function chosenGrades() {
      if (state.grade) return [state.grade];
      return band === "G9-G10" ? ["G9", "G10"] : ["G11", "G12"];
    }

    function contactBlock() {
      var rows = chosenGrades().map(function (g) {
        var c = A.contacts[g];
        return '<div class="row"><span><b>' + g + '</b> · ' + esc(c.role) + '：' + esc(c.name) + '</span>' +
          (c.email ? '<a href="mailto:' + c.email + '">' + esc(c.email) + '</a>' : '<span>请直接联系你的升学老师</span>') + '</div>';
      }).join("");
      return '<div class="contact-box"><h5>升学指导联系方式</h5>' + rows +
        '<div class="warn">⚠ 每年升学联络人随年级组升入新的年级，请以当学年通知为准。</div></div>';
    }

    function srcList(items) {
      return '<div class="src-head">📚 资料库来源 · 点击可跳转</div><div class="src-list">' +
        items.map(function (a, i) {
          return '<a class="src" href="article.html?id=' + encodeURIComponent(a.id) + '">' +
            '<span class="n">' + (i + 1) + '</span><span><span class="t">' + esc(a.title) + '</span>' +
            '<span class="u">' + esc(catById[a.cat] ? catById[a.cat].title : "") + ' · 更新 ' + esc(a.updated) + '</span></span>' +
            '<span class="arrow">→</span></a>';
        }).join("") + '</div>';
    }

    function feedbackBlock() {
      return '<div class="feedback"><span>这条回答有用吗？</span>' +
        '<button type="button" class="fb-btn" data-fb="up">有用</button>' +
        '<button type="button" class="fb-btn" data-fb="down">没用</button></div>';
    }

    function timeliness(extra) {
      return '<div class="timeliness">🕘 适用 ' + esc(A.applySeason) + ' · 资料更新于 ' + esc(A.dataUpdated) +
        ' · 以院校官网为准' + (extra ? ' · <span style="color:#a8443b">' + extra + '</span>' : "") + '</div>';
    }

    /* 组装回答 */
    function buildAnswer(question) {
      var q = question.trim();
      var sensitive = /截止|deadline|ddl|费用|学费|多少钱|政策|日期|什么时候|要求/i.test(q);

      // 1) 明确询问联系人
      if (/联系人|找谁|联系方式|邮箱|电话|老师.*(联系|咨询)|顾问/.test(q)) {
        return {
          html: '<p><strong>按年级联系对应的升学老师最直接。</strong></p>' +
            '<p>资料库主要存放通用信息，个案判断（选校名单、文书方向、材料问题）建议直接约老师聊一次。</p>' +
            contactBlock() + feedbackBlock(),
          log: true
        };
      }

      // 2) 检索资料库（目标国家作为偏好词加入检索）
      var countryBias = state.country && state.country !== "还没有确定" ? " " + state.country : "";
      var matches = topMatches(q + countryBias, { band: band, grade: state.grade || null }, 2);

      if (!matches.length) {
        logUnanswered(q);
        return {
          html: '<p><strong>资料库里没有这方面的信息。</strong></p>' +
            '<p>我不会编造答案，也不会用网上说法替代学校口径。这个问题已经记录，升学中心的老师会评估后补充进资料库。</p>' +
            '<p>如果你比较着急，可以直接联系你的升学老师：</p>' +
            contactBlock() +
            '<div class="src-head">换个说法再试试？</div><div class="src-list" style="display:block">' +
            (window.SUGGESTED[band] || []).slice(0, 3).map(function (s) {
              return '<a class="src" href="#" data-ask="' + esc(s) + '" style="margin-bottom:8px">' +
                '<span class="n">?</span><span><span class="t">' + esc(s) + '</span></span><span class="arrow">→</span></a>';
            }).join("") + '</div>' + feedbackBlock(),
          log: true
        };
      }

      var arts = matches.map(function (m) { return m.doc.a; });

      // 问题里直接点名了某一篇（如从文章页跳转过来），就以这一篇为准
      var tm = q.match(/《([^》]{2,40})》/);
      if (tm) {
        var hit = ARTS.filter(function (x) { return x.title === tm[1]; })[0] ||
                  ARTS.filter(function (x) { return x.title.indexOf(tm[1]) >= 0 || tm[1].indexOf(x.title) >= 0; })[0];
        if (hit) arts = [hit];
      }

      var lead = state.grade
        ? "按你所在的 " + state.grade + " 年级，最相关的是这些："
        : "根据资料库，最相关的是这些内容：";

      var body = '<p>' + esc(lead) + '</p>';
      arts.forEach(function (a) {
        body += '<p><strong>《' + esc(a.title) + '》</strong></p>';
        body += '<ul>' + a.keyPoints.slice(0, 3).map(function (k) { return '<li>' + esc(k) + '</li>'; }).join("") + '</ul>';
      });
      if (state.country) {
        body += '<p style="font-size:13px;color:#7c7568">已按「目标国家：' + esc(state.country) + '」优先排序；如需该国专属细节，可继续问我。</p>';
      }
      body += srcList(arts);
      body += timeliness(sensitive ? "涉及日期/费用/政策，请以官网最新发布为准" : "");
      body += feedbackBlock();
      return { html: body, log: true };
    }

    function logUnanswered(q) {
      var list = store.get("unanswered", []);
      list.unshift({ q: q, band: band, grade: state.grade || null, at: new Date().toISOString() });
      store.set("unanswered", list.slice(0, 100));
    }

    function addMsg(role, html) {
      var el = document.createElement("div");
      el.className = "msg " + (role === "me" ? "me" : "bot");
      el.innerHTML = '<span class="av">' + (role === "me" ? "你" : "问") + '</span>' +
        '<div class="bubble">' + html + '</div>';
      scroll.appendChild(el);
      scroll.scrollTop = scroll.scrollHeight;
      if (window.innerWidth <= 720) el.scrollIntoView({ block: "end", behavior: "smooth" });
      return el;
    }

    function hideSuggest() { suggestWrap.style.display = "none"; }

    function ask(question) {
      var q = (question || "").trim();
      if (!q) return;
      hideSuggest();
      addMsg("me", esc(q));
      input.value = "";
      var bot = addMsg("bot", '<div class="typing"><i></i><i></i><i></i></div>');
      var delay = 420 + Math.min(700, q.length * 22);
      setTimeout(function () {
        var ans = buildAnswer(q);
        bot.querySelector(".bubble").innerHTML = ans.html;
        scroll.scrollTop = scroll.scrollHeight;
        if (window.innerWidth <= 720) bot.scrollIntoView({ block: "end", behavior: "smooth" });
      }, delay);
    }

    // 推荐问题
    var qs = window.SUGGESTED[band] || [];
    var bn = $("#bandNow");
    if (bn) bn.textContent = band.replace("-", "–");
    suggestWrap.innerHTML = '<h5>可以这样问</h5>' +
      qs.map(function (q) { return '<button type="button" class="suggest-btn" data-ask="' + esc(q) + '">' + esc(q) + '</button>'; }).join("");

    // 初次问候
    addMsg("bot", '<p>你好，我是升学助手 👋</p>' +
      '<p>我只会回答<strong>资料库里有的内容</strong>，并附上来源链接。没有的信息我会直说，不会编。</p>' +
      '<p style="font-size:13px;color:#7c7568">当前学段：' + band.replace("-", "–") + (state.grade ? " · 年级 " + state.grade : "") + '。可以在左侧设置年级和目标国家。</p>');

    // 事件
    form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input.value); }
    });
    document.addEventListener("click", function (e) {
      var askBtn = e.target.closest && e.target.closest("[data-ask]");
      if (askBtn) { e.preventDefault(); ask(askBtn.getAttribute("data-ask")); return; }
      var fb = e.target.closest && e.target.closest(".fb-btn");
      if (fb) {
        var bubble = fb.closest(".bubble");
        var box = fb.closest(".feedback");
        $$(".fb-btn", box).forEach(function (b) { b.classList.remove("done"); });
        fb.classList.add("done");
        var list = store.get("feedback", []);
        list.unshift({ v: fb.getAttribute("data-fb"), at: new Date().toISOString() });
        store.set("feedback", list.slice(0, 200));
        var note = box.querySelector(".fb-note");
        if (!note) {
          note = document.createElement("span");
          note.className = "fb-note";
          note.style.fontSize = "11.5px";
          note.style.color = "#8a8275";
          box.appendChild(note);
        }
        note.textContent = "已记录，谢谢";
        return;
      }
      var src = e.target.closest && e.target.closest(".src[href='#']");
      if (src) e.preventDefault();
    });

    gradeSel.addEventListener("change", function () {
      state.grade = gradeSel.value;
      store.set("grade", state.grade);
      addMsg("bot", '<p>好的，已记录你的年级：<strong>' + (state.grade || "未设置") + '</strong>。' +
        (state.grade ? '之后的回答会优先匹配该年级的资料。' : '') + '</p>');
    });
    countrySel.addEventListener("change", function () {
      state.country = countrySel.value;
      store.set("country", state.country);
      addMsg("bot", '<p>目标国家：<strong>' + (state.country || "未设置") + '</strong>。' +
        (state.country ? '我会优先给出与该国家相关的资料。' : '') + '</p>');
    });
    document.addEventListener("bandchange", function (e) {
      band = e.detail;
      var bn = $("#bandNow");
      if (bn) bn.textContent = band.replace("-", "–");
      var tips = window.SUGGESTED[band] || [];
      suggestWrap.querySelectorAll("[data-ask]").forEach(function (b, i) {
        if (tips[i]) { b.setAttribute("data-ask", tips[i]); b.textContent = tips[i]; }
      });
      addMsg("bot", '<p>已切换到 <strong>' + band.replace("-", "–") + '</strong>。' +
        (state.grade && !chosenGrades().some(function (g) { return g === state.grade; })
          ? '你设置的年级（' + state.grade + '）与当前学段不一致，建议在左侧重新选择。' : "") + '</p>');
    });

    // 从首页带入问题
    var pre = params.get("q");
    if (pre) setTimeout(function () { ask(pre); }, 320);
  }

  /* ---------------- 启动 ---------------- */
  // 调试用：暴露检索函数，便于本地校验回答相关性
  window.__MSA = { queryTokens: queryTokens, rank: rank, topMatches: topMatches, DOCS: DOCS, idf: idf };

  document.addEventListener("DOMContentLoaded", function () {
    var page = document.body.getAttribute("data-page");
    if (page === "home") { mount("home"); initHome(); }
    else if (page === "library") { mount("library"); initLibrary(); }
    else if (page === "article") { mount("library"); initArticle(); }
    else if (page === "agent") { mount("agent"); initAgent(); }
    else { mount(""); }
  });
})();
