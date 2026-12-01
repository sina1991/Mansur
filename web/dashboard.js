(function () {
  var prefix = location.pathname.replace(/\/$/, "");
  var csrf = document.querySelector('meta[name="csrf-token"]').content;
  var view = document.querySelector("#view");
  var toast = document.querySelector("#toast");
  var units = [];
  var jobs = [];
  var titles = {overview:"Overview",units:"Units",jobs:"Jobs",schedule:"Scheduling",execution:"Execution",finance:"Finance",reports:"Reports"};

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char];
    });
  }
  function api(path, options) {
    options = options || {};
    options.headers = Object.assign({}, options.headers || {});
    if (options.body) {
      options.headers["Content-Type"] = "application/json";
      options.headers["X-CSRF-Token"] = csrf;
    }
    return fetch(prefix + path, options).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) throw new Error(data.error || "Request failed");
        return data;
      });
    });
  }
  function notify(message, error) {
    toast.textContent = message;
    toast.classList.toggle("error", !!error);
    toast.hidden = false;
    setTimeout(function () { toast.hidden = true; }, 4500);
  }
  function table(headers, body, empty) {
    return '<div class="table-wrap"><table><thead><tr>' + headers.map(function (h) { return "<th>" + h + "</th>"; }).join("") +
      '</tr></thead><tbody>' + (body || '<tr><td class="empty" colspan="' + headers.length + '">' + (empty || "No records yet") + "</td></tr>") +
      "</tbody></table></div>";
  }
  function render(page) {
    document.querySelectorAll(".nav-item").forEach(function (item) { item.classList.toggle("active", item.dataset.page === page); });
    document.querySelector("#page-title").textContent = titles[page];
    view.innerHTML = '<div class="loading">Loading ' + titles[page].toLowerCase() + '…</div>';
    var tasks = {
      overview: renderOverview, units: renderUnits, jobs: renderJobs, schedule: renderSchedule,
      execution: renderExecution, finance: renderFinance, reports: renderReports
    };
    Promise.resolve(tasks[page]()).catch(function (error) {
      view.innerHTML = '<div class="empty-state"><strong>Could not load this section</strong><p>' + esc(error.message) + "</p></div>";
    });
  }
  function renderOverview() {
    return api("/api/overview").then(function (data) {
      var recent = data.recent_jobs.slice().reverse().map(function (job) {
        return "<tr><td>#"+job.id+"</td><td>"+esc(job.customer)+"</td><td>"+esc(job.site)+"</td><td>"+esc(job.manager || "—")+
          '</td><td><span class="state '+job.state+'">'+esc(job.state)+'</span></td><td>'+job.priority+"/5</td></tr>";
      }).join("");
      view.innerHTML = '<div class="stat-grid"><article class="stat-card"><span>Active units</span><strong>'+data.units+'</strong><small>Available profiles</small><i>▰</i></article>'+
        '<article class="stat-card"><span>Open jobs</span><strong>'+data.open_jobs+'</strong><small>In the workflow</small><i>▤</i></article>'+
        '<article class="stat-card"><span>In execution</span><strong>'+data.in_progress+'</strong><small>Currently underway</small><i>↗</i></article>'+
        '<article class="stat-card"><span>Recorded amounts</span><strong>'+Number(data.balance_irr).toLocaleString()+'</strong><small>IRR · ledger total</small><i>◉</i></article></div>'+
        '<section class="card"><div class="card-heading"><div><h2>Recent jobs</h2><p>Latest requests and current status</p></div><button class="text-button" data-go="jobs">View jobs →</button></div>'+
        table(["Job","Customer","Site","Manager","Status","Priority"],recent,"No jobs have been created")+"</section>";
    });
  }
  function renderUnits() {
    return Promise.all([api("/api/units"),api("/api/unit-drafts")]).then(function (data) {
      units = data[0];
      var drafts = data[1].filter(function (d) { return d.status === "draft"; });
      var unitRows = units.map(function (u) {
        var action = u.status === "active" ? '<button class="small-action" data-deactivate="'+u.id+'">Deactivate</button>' :
          '<button class="small-action" data-activate="'+u.id+'">Activate</button>';
        var weight = [50,70,80].includes(u.tons) ? u.tons : "unknown";
        return '<tr><td><img class="crane-icon" src="'+prefix+'/assets/crane-'+weight+'.svg" alt="'+u.tons+' ton crane"> U-'+u.id+'</td>'+
          '<td><strong>'+esc(u.manager)+'</strong><small class="subcell">'+esc(u.mobile)+'</small></td>'+
          '<td>'+esc(u.plate)+'</td><td>'+esc(u.kind)+'<small class="subcell">'+u.tons+' t · '+esc(u.color)+'</small></td>'+
          '<td>'+esc(u.notes||"—")+'</td><td><span class="state '+u.status+'">'+u.status+'</span></td><td>'+action+'</td></tr>';
      }).join("");
      var draftRows = drafts.map(function (d) {
        var weight = [50,70,80].includes(d.source_tons) ? d.source_tons : "unknown";
        return '<tr><td><img class="crane-icon" src="'+prefix+'/assets/crane-'+weight+'.svg" alt="'+(d.source_tons||"Unknown")+' ton crane"> D-'+d.id+'</td>'+
          '<td>'+esc(d.manager)+'</td><td>'+esc(d.source_spec||"Missing")+
          (d.possible_duplicate_spec ? '<small class="warning-cell">Possible duplicate specification</small>' : '')+'</td>'+
          '<td>'+(d.source_tons ? d.source_tons+" t" : "Missing")+'</td><td><span class="state inactive">Draft</span></td></tr>';
      }).join("");
      var options = drafts.map(function (d) {
        return '<option value="'+d.id+'" data-manager="'+esc(d.manager)+'" data-tons="'+(d.source_tons||"")+'">D-'+d.id+' · '+esc(d.manager)+'</option>';
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Imported profile drafts</h2><p>'+drafts.length+' profiles require manager review before they can be assigned</p></div></div>'+
        table(["Draft","Manager","Source specification","Capacity from source","State"],draftRows,"No pending drafts")+
        '<p class="muted">Import the extracted workbook rows from the terminal with mansur -unit -import-source. Drafts stay out of scheduling until completed.</p></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Complete a draft profile</h2><p>Confirm the source details and supply missing contact and equipment fields</p></div></div>'+
        '<form class="form-grid" id="draft-form"><label>Draft profile<select name="draft_id" required><option value="">Select a draft</option>'+options+'</select></label>'+
        '<label>Manager<input name="manager" required></label><label>Mobile<input name="mobile" required></label><label>Plate<input name="plate" required></label>'+
        '<label>Equipment type<input name="kind" required></label><label>Capacity (tons)<input name="tons" type="number" min="1" required></label>'+
        '<label>Color<input name="color" required></label><label class="wide">Special notes<input name="notes"></label>'+
        '<button class="primary-button">Complete profile</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Completed unit profiles</h2><p>'+units.length+' profiles</p></div></div>'+
        table(["Unit","Manager","Plate","Equipment","Special notes","Status","Action"],unitRows,"No completed unit profiles yet")+'</section>';
    });
  }
  function renderJobs() {
    return api("/api/jobs").then(function (data) {
      jobs = data;
      var rows = jobs.map(function (j) {
        return '<tr><td>J-'+j.id+'</td><td>'+esc(j.customer)+'</td><td>'+esc(j.site)+'</td><td>'+esc(j.kind)+' · '+j.tons+' t</td>'+
          '<td>'+j.priority+'/5</td><td><span class="state '+j.state+'">'+j.state+'</span></td><td>'+
          (j.state === "requested" ? '<button class="small-action" data-issue="'+j.id+'">Issue mission</button>' : "—")+"</td></tr>";
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>New mission request</h2><p>Customer requirements and priority</p></div></div>'+
        '<form class="form-grid" id="job-form"><label>Customer<input name="customer" required></label><label>Site<input name="site" required></label>'+
        '<label>Equipment type<input name="kind" required></label><label>Required capacity (tons)<input name="tons" type="number" min="1" required></label>'+
        '<label>Priority<select name="priority"><option value="3">3 · Normal</option><option value="4">4 · High</option><option value="5">5 · Urgent</option><option value="2">2 · Low</option><option value="1">1 · Lowest</option></select></label>'+
        '<label class="wide">Work scope<input name="scope" required></label><button class="primary-button">Create request</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Jobs</h2><p>Requests, issued missions, and completed work</p></div></div>'+
        table(["ID","Customer","Site","Requirement","Priority","Status","Action"],rows,"No jobs yet")+"</section>";
    });
  }
  function renderSchedule() {
    return Promise.all([api("/api/schedule"),api("/api/units")]).then(function (data) {
      units = data[1];
      var rows = data[0].map(function (j) {
        return '<tr><td>J-'+j.id+'</td><td>'+esc(j.customer)+'</td><td>'+esc(j.site)+'</td><td>'+esc(j.kind)+' · '+j.tons+' t</td>'+
          '<td>'+j.priority+'/5</td><td><button class="small-action" data-propose="'+j.id+'">Find units</button></td></tr>';
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Issued mission queue</h2><p>Priority 5 appears first. Select a suitable active unit.</p></div></div>'+
        table(["ID","Customer","Site","Requirement","Priority","Candidates"],rows,"No issued jobs in the queue")+
        '</section><section class="card" id="candidates"><div class="card-heading"><div><h2>Unit suggestions</h2><p>Review unit notes before assignment</p></div></div><p class="muted">Choose Find units on a mission.</p></section>';
    });
  }
  function renderExecution() {
    return Promise.all([api("/api/jobs"),api("/api/execution")]).then(function (data) {
      var active = data[0].filter(function (j) { return ["assigned","in_progress"].includes(j.state); });
      var rows = data[1].map(function (e) {
        return '<tr><td>J-'+e.job_id+'</td><td>'+esc(e.manager)+'</td><td>'+esc(e.plate)+'</td><td>'+esc(e.event)+'</td>'+
          '<td><span class="state '+e.state+'">'+e.state+'</span></td><td>'+esc(e.note)+'</td><td>'+esc(e.created_at)+'</td></tr>';
      }).join("");
      var opts = active.map(function (j) { return '<option value="'+j.id+'">J-'+j.id+' · '+esc(j.customer)+' · '+j.state+'</option>'; }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Update mission</h2><p>Start, report progress, or finish</p></div></div>'+
        '<form class="form-grid" id="execution-form"><label>Mission<select name="job_id" required>'+opts+'</select></label>'+
        '<label>Action<select name="action"><option value="start">Start work</option><option value="update">Progress update</option><option value="finish">Finish and post finance</option></select></label>'+
        '<label class="minutes-field" hidden>Work minutes<input name="minutes" type="number" min="1"></label>'+
        '<label class="amount-field" hidden>Amount (IRR)<input name="amount_irr" type="number" min="0"></label>'+
        '<label class="wide">Report / notes<input name="note" required></label><button class="primary-button">Save update</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Execution log</h2><p>Time-stamped field reports</p></div></div>'+
        table(["Job","Manager","Plate","Event","Status","Report","Time"],rows,"No execution updates")+"</section>";
    });
  }
  function renderFinance() {
    return api("/api/finance").then(function (data) {
      var rows = data.map(function (x) {
        return '<tr><td>J-'+x.job_id+'</td><td>U-'+x.unit_id+'</td><td>'+esc(x.manager)+'</td><td>'+esc(x.plate)+'</td>'+
          '<td>'+Number(x.amount_irr).toLocaleString()+' IRR</td><td>'+esc(x.posted_at)+'</td></tr>';
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Financial ledger</h2><p>Amounts posted to the unit profile assigned to each mission</p></div></div>'+
        table(["Job","Unit","Manager","Plate","Amount","Posted"],rows,"No financial entries yet")+"</section>";
    });
  }
  function renderReports() {
    view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Data explorer</h2><p>Filter records from the Mansur database</p></div></div>'+
      '<form class="form-grid" id="report-form"><label>Dataset<select name="dataset"><option>units</option><option>unit-drafts</option><option>unit-changes</option><option>jobs</option><option>assignments</option><option>documents</option><option>execution</option><option>finance</option></select></label>'+
      '<label class="wide">Filter expression<input name="filter" placeholder="status=active · tons>=50 · manager~Ali"></label><button class="primary-button">Run report</button></form></section>'+
      '<section class="card"><div class="card-heading"><div><h2>Results</h2><p>Matching SQLite records</p></div></div><pre class="json-output" id="report-output">Choose a dataset and run a report.</pre></section>';
  }

  view.addEventListener("submit", function (event) {
    event.preventDefault();
    var form = event.target;
    var data = Object.fromEntries(new FormData(form));
    var task;
    if (form.id === "draft-form") {
      data.draft_id = Number(data.draft_id);
      data.tons = Number(data.tons);
      data.action = "complete";
      task = api("/api/unit-drafts",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Draft completed and added to the active unit list."); return renderUnits(); });
    } else if (form.id === "unit-form") {
      data.tons = Number(data.tons);
      task = api("/api/units",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Unit profile created."); return renderUnits(); });
    } else if (form.id === "job-form") {
      data.tons = Number(data.tons); data.priority = Number(data.priority);
      task = api("/api/jobs",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Mission request created."); return renderJobs(); });
    } else if (form.id === "execution-form") {
      data.job_id = Number(data.job_id);
      if (data.action === "finish") { data.minutes = Number(data.minutes); data.amount_irr = Number(data.amount_irr); }
      task = api("/api/execution",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Execution update saved."); return renderExecution(); });
    } else if (form.id === "report-form") {
      var query = new URLSearchParams({dataset:data.dataset});
      if (data.filter.trim()) query.set("filter",data.filter.trim());
      task = api("/api/reports?"+query).then(function (result) { document.querySelector("#report-output").textContent=JSON.stringify(result,null,2); });
    }
    if (task) task.catch(function (error) { notify(error.message,true); });
  });

  view.addEventListener("change", function (event) {
    if (event.target.name === "draft_id") {
      var option = event.target.selectedOptions[0];
      var form = document.querySelector("#draft-form");
      if (option && option.value && form) {
        form.elements.manager.value = option.dataset.manager || "";
        form.elements.tons.value = option.dataset.tons || "";
      }
    }
    if (event.target.name === "action" && document.querySelector("#execution-form")) {
      var finish = event.target.value === "finish";
      view.querySelector(".minutes-field").hidden = !finish;
      view.querySelector(".amount-field").hidden = !finish;
      view.querySelector('[name="minutes"]').required = finish;
      view.querySelector('[name="amount_irr"]').required = finish;
    }
  });
  view.addEventListener("click", function (event) {
    var button = event.target.closest("button");
    if (!button) return;
    var task;
    if (button.dataset.go) return render(button.dataset.go);
    if (button.dataset.issue) {
      task = api("/api/jobs",{method:"POST",body:JSON.stringify({action:"issue",job_id:Number(button.dataset.issue)})})
        .then(function () { notify("Mission document issued."); return renderJobs(); });
    } else if (button.dataset.activate || button.dataset.deactivate) {
      var unitId = Number(button.dataset.activate || button.dataset.deactivate);
      var payload = {unit_id:unitId,action:button.dataset.activate?"activate":"deactivate"};
      if (payload.action === "deactivate") { payload.reason=prompt("Reason for deactivation"); if (!payload.reason) return; }
      task = api("/api/units",{method:"POST",body:JSON.stringify(payload)}).then(function () { notify("Unit status updated."); return renderUnits(); });
    } else if (button.dataset.propose) {
      task = api("/api/proposals?job_id="+button.dataset.propose).then(function (list) {
        var target = document.querySelector("#candidates");
        if (!list.length) { target.innerHTML='<div class="empty-state"><strong>No suitable active unit is available</strong></div>'; return; }
        var rows = list.map(function (u) { return '<tr><td>U-'+u.unit_id+'</td><td>'+esc(u.manager)+'</td><td>'+esc(u.plate)+'</td>'+
          '<td>'+u.tons+' t · '+esc(u.kind)+'</td><td>'+esc(u.notes||"—")+'</td><td><button class="small-action" data-assign-job="'+button.dataset.propose+'" data-assign-unit="'+u.unit_id+'">Assign</button></td></tr>'; }).join("");
        target.innerHTML='<div class="card-heading"><div><h2>Suitable active units</h2><p>Review notes before assigning</p></div></div>'+table(["ID","Manager","Plate","Equipment","Special notes","Action"],rows);
      });
    } else if (button.dataset.assignJob) {
      task = api("/api/schedule",{method:"POST",body:JSON.stringify({action:"assign",job_id:Number(button.dataset.assignJob),unit_id:Number(button.dataset.assignUnit)})})
        .then(function () { notify("Unit assigned and dispatch document created."); return renderSchedule(); });
    }
    if (task) task.catch(function (error) { notify(error.message,true); });
  });
  document.querySelector("#navigation").addEventListener("click", function (event) {
    var button=event.target.closest("[data-page]"); if (button) render(button.dataset.page);
  });
  document.querySelector("#account-name").textContent=document.body.dataset.user||"";
  render("overview");
})();
