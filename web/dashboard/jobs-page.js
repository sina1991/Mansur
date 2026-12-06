import {escape as esc} from "./components.js";
import {table} from "./forms.js";

export function createJobsPage({view, api, notify, translateText, hasGrant, isActive}) {
  let jobs = [];

  function renderJobs() {
    return api("/api/jobs").then(function (data) {
      if (!isActive()) return;
      jobs = data;
      var rows = jobs.map(function (j) {
        return '<tr><td>J-'+j.id+'</td><td>'+esc(j.customer)+'</td><td>'+esc(j.site)+'</td><td>'+esc(j.kind)+' · '+j.tons+' t</td>'+
          '<td>'+j.priority+'/5</td><td><span class="state '+j.state+'">'+j.state+'</span></td><td>'+
          (j.state === "requested" ? '<button class="small-action" data-edit-job="'+j.id+'">Edit</button>' +
            (hasGrant("issue") ? ' <button class="small-action" data-issue="'+j.id+'">Issue mission</button>' : "") : "—")+"</td></tr>";
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>New mission request</h2><p>Customer requirements and priority</p></div></div>'+
        '<form class="form-grid" id="job-form"><label>Customer<input name="customer" value="شرکت نمونه" required></label><div class="site-field"><label>Site<input name="site" value="پروژهٔ نمونه" required></label>'+
        '<input type="hidden" name="site_latitude"><input type="hidden" name="site_longitude">'+
        '<div class="site-actions"><button class="small-action" type="button" data-pick-location>Select on map</button>'+
        '<button class="small-action" type="button" data-clear-location hidden>Remove location</button>'+
        '<bdi data-site-coordinates></bdi></div></div>'+
        '<label>Equipment type<input name="kind" value="telescopic" required></label><label>Required capacity (tons)<input name="tons" type="number" min="1" value="50" required></label>'+
        '<label>Priority<select name="priority"><option value="3">3 · Normal</option><option value="4">4 · High</option><option value="5">5 · Urgent</option><option value="2">2 · Low</option><option value="1">1 · Lowest</option></select></label>'+
        '<label class="wide">Work scope<input name="scope" value="جابجایی تجهیزات نمونه" required></label><button class="primary-button" id="job-submit">Create request</button><button class="small-action" type="button" id="cancel-job-edit" hidden>Cancel edit</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Jobs</h2><p>Requests, issued missions, and completed work</p></div></div>'+
        table(["ID","Customer","Site","Requirement","Priority","Status","Action"],rows,"No jobs yet")+"</section>";
    });
  }

  function submit(form) {
    var data = Object.fromEntries(new FormData(form));
    if (form.id === "job-form") {
      data.tons = Number(data.tons); data.priority = Number(data.priority);
      data.site_latitude = data.site_latitude === "" ? null : Number(data.site_latitude);
      data.site_longitude = data.site_longitude === "" ? null : Number(data.site_longitude);
      if (form.dataset.jobId) {
        data.action = "edit"; data.job_id = Number(form.dataset.jobId);
        return api("/api/jobs",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Mission request updated."); return renderJobs(); });
      } else {
        return api("/api/jobs",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Mission request created."); return renderJobs(); });
      }
    }
  }

  function click(button) {
    if (button.hasAttribute("data-pick-location")) {
      mansurMap.pick(button.form); return;
    }
    if (button.hasAttribute("data-clear-location")) {
      button.form.elements.site_latitude.value = button.form.elements.site_longitude.value = "";
      mansurMap.showCoordinates(button.form); return;
    }
    if (button.id === "cancel-job-edit") {
      var jobForm = view.querySelector("#job-form");
      jobForm.reset(); delete jobForm.dataset.jobId;
      mansurMap.showCoordinates(jobForm);
      view.querySelector("#job-submit").textContent = translateText("Create request");
      button.hidden = true; return;
    }
    if (button.dataset.editJob) {
      var selectedJob = jobs.find(function (item) { return Number(item.id) === Number(button.dataset.editJob); });
      if (!selectedJob || selectedJob.state !== "requested") return;
      var jobForm = view.querySelector("#job-form");
      ["customer","site","kind","tons","priority","scope","site_latitude","site_longitude"].forEach(function (field) {
        jobForm.elements[field].value = selectedJob[field] ?? "";
      });
      mansurMap.showCoordinates(jobForm);
      jobForm.dataset.jobId = selectedJob.id;
      view.querySelector("#job-submit").textContent = translateText("Save mission changes");
      view.querySelector("#cancel-job-edit").hidden = false;
      jobForm.scrollIntoView({behavior:"smooth",block:"center"}); return;
    }
    if (button.dataset.issue) {
      return api("/api/jobs",{method:"POST",body:JSON.stringify({action:"issue",job_id:Number(button.dataset.issue)})})
        .then(function () { notify("Mission document issued."); return renderJobs(); });
    }
  }

  return {mount: renderJobs, submit, click};
}
