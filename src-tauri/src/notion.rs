use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;


#[derive(Clone)]
pub struct NotionManager {
    client: Client,
    database_id: String,
    data_source_id: std::sync::Arc<tokio::sync::Mutex<Option<String>>>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub status: String,
    pub priority: Option<String>,
    #[serde(rename = "dueDate")]
    pub due_date: Option<String>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct Counts {
    pub today: usize,
    pub inbox: usize,
    pub upcoming: usize,
}

impl NotionManager {
    pub fn new(token: String, database_id: String) -> Self {
        let client = Client::builder()
            .default_headers({
                let mut headers = reqwest::header::HeaderMap::new();
                headers.insert(
                    "Authorization",
                    format!("Bearer {}", token).parse().unwrap(),
                );
                headers.insert("Notion-Version", "2022-06-28".parse().unwrap()); // Using older stable version if possible or check if 2025-09-03 is needed
                // The JS code used 2025-09-03 for data_sources. If that's a private or beta API, we must match it.
                // Assuming we need to match the version for data_sources support.
                 headers.insert("Notion-Version", "2025-09-03".parse().unwrap());
                headers
            })
            .build()
            .unwrap();

        Self {
            client,
            database_id,
            data_source_id: std::sync::Arc::new(tokio::sync::Mutex::new(None)),
        }
    }

    async fn get_data_source_id(&self) -> String {
        let mut cache = self.data_source_id.lock().await;
        if let Some(id) = &*cache {
            return id.clone();
        }

        // Retrieve database to get data_source_id if applicable
        // The API endpoint for databases retrieve is GET https://api.notion.com/v1/databases/{database_id}
        let url = format!("https://api.notion.com/v1/databases/{}", self.database_id);
        
        match self.client.get(&url).send().await {
            Ok(res) => {
                if let Ok(json) = res.json::<serde_json::Value>().await {
                    // Check for data_sources array in response (new API feature)
                    if let Some(sources) = json.get("data_sources") {
                        if let Some(arr) = sources.as_array() {
                            if let Some(first) = arr.first() {
                                if let Some(id) = first.get("id").and_then(|v| v.as_str()) {
                                    let id_str = id.to_string();
                                    *cache = Some(id_str.clone());
                                    return id_str;
                                }
                            }
                        }
                    }
                }
            }
            Err(_) => {}
        };

        // Fallback to database_id
        *cache = Some(self.database_id.clone());
        self.database_id.clone()
    }

    pub async fn get_tasks(&self, filter: &str) -> Result<Vec<Task>, String> {
        let ds_id = self.get_data_source_id().await;
        // API path: data_sources/{dsId}/query 
        // Warning: standard public API is databases/{id}/query. 
        // The JS used data_sources/{dsId}/query. We must match it if it's a specific internal/beta API.
        // Assuming public API for now? No, the JS code explicitly handled data_sources. 
        // Let's use the same endpoint as JS: `data_sources/${dsId}/query` -> `v1/data_sources/...`?
        // JS path was: `data_sources/${dsId}/query`. Client base URL is usually `https://api.notion.com/v1/`.
        
        let url = format!("https://api.notion.com/v1/data_sources/{}/query", ds_id);
        
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();

        let allowed_statuses = json!({
            "or": [
                { "property": "Status", "status": { "equals": "Not started" } },
                { "property": "Status", "status": { "equals": "In progress" } }
            ]
        });

        let filter_config = match filter {
            "today" => json!({
                "and": [
                    { "property": "Due date", "date": { "equals": today } },
                    allowed_statuses
                ]
            }),
            "inbox" => json!({
                "and": [
                    { "property": "Due date", "date": { "is_empty": true } },
                    allowed_statuses
                ]
            }),
            "upcoming" => json!({
                "and": [
                    { "property": "Due date", "date": { "after": today } },
                    allowed_statuses
                ]
            }),
            _ => allowed_statuses
        };

        let body = json!({
            "filter": filter_config,
            "sorts": [
                { "property": "Priority", "direction": "ascending" },
                { "property": "Due date", "direction": "ascending" }
            ]
        });

        let res = self.client.post(&url).json(&body).send().await
            .map_err(|e| e.to_string())?;

        let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
        
        // Map results
        let mut tasks = Vec::new();
        if let Some(results) = json.get("results").and_then(|r| r.as_array()) {
            for page in results {
                let id = page.get("id").and_then(|s| s.as_str()).unwrap_or_default().to_string();
                let props = page.get("properties");
                
                let title = props.and_then(|p| p.get("Task name"))
                    .and_then(|n| n.get("title"))
                    .and_then(|t| t.as_array())
                    .and_then(|a| a.first())
                    .and_then(|t| t.get("plain_text"))
                    .and_then(|t| t.as_str())
                    .unwrap_or("Untitled")
                    .to_string();

                let status = props.and_then(|p| p.get("Status"))
                    .and_then(|s| s.get("status"))
                    .and_then(|n| n.get("name"))
                    .and_then(|s| s.as_str())
                    .unwrap_or("Not started")
                    .to_string();
                
                let priority = props.and_then(|p| p.get("Priority"))
                    .and_then(|s| s.get("select"))
                    .and_then(|n| n.get("name"))
                    .and_then(|s| s.as_str())
                    .map(|s| s.to_string());

                let due_date = props.and_then(|p| p.get("Due date"))
                    .and_then(|d| d.get("date"))
                    .and_then(|s| s.get("start"))
                    .and_then(|s| s.as_str())
                    .map(|s| s.to_string());

                tasks.push(Task { id, title, status, priority, due_date });
            }
        }
        
        Ok(tasks)
    }

    pub async fn create_task(&self, title: &str) -> Result<Task, String> {
        let ds_id = self.get_data_source_id().await;
        // https://api.notion.com/v1/pages
        let url = "https://api.notion.com/v1/pages";
        
        let body = json!({
            "parent": { "data_source_id": ds_id },
            "properties": {
                "Task name": {
                    "title": [{ "text": { "content": title } }]
                },
                "Status": {
                    "status": { "name": "Not started" }
                }
            }
        });

        let res = self.client.post(url).json(&body).send().await
            .map_err(|e| e.to_string())?;
            
        let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
        
        // Simply return success task structure as we optimistically assume success if ID is present
        // Or re-parse the response properly
        let id = json.get("id").and_then(|s| s.as_str()).unwrap_or_default().to_string();
        
        if id.is_empty() {
            return Err("Failed to create task, no ID returned".to_string());
        }

        Ok(Task {
            id,
            title: title.to_string(),
            status: "Not started".to_string(),
            priority: None,
            due_date: None,
        })
    }
    
    pub async fn update_task(&self, task_id: &str, updates: serde_json::Value) -> Result<bool, String> {
        let url = format!("https://api.notion.com/v1/pages/{}", task_id);
        
        let mut properties = serde_json::Map::new();

        if let Some(status) = updates.get("status").and_then(|s| s.as_str()) {
             properties.insert("Status".to_string(), json!({
                 "status": { "name": status }
             }));
        }

        // Minimal implementation for other fields if needed
        
        let body = json!({ "properties": properties });

        let res = self.client.patch(&url).json(&body).send().await;
        
        match res {
            Ok(r) => Ok(r.status().is_success()),
            Err(e) => Err(e.to_string()),
        }
    }

    pub async fn complete_task(&self, task_id: &str) -> Result<bool, String> {
        let url = format!("https://api.notion.com/v1/pages/{}", task_id);
        
        let body = json!({
            "properties": {
                "Status": {
                    "status": { "name": "Done" }
                }
            }
        });

        let res = self.client.patch(&url).json(&body).send().await;
        match res {
            Ok(r) => Ok(r.status().is_success()),
            Err(e) => Err(e.to_string()),
        }
    }

    pub async fn get_counts(&self) -> Result<Counts, String> {
        // Run queries in parallel? For simplicity, sequential for now or tokio::join!
        // We reuse get_tasks logic but we need count only.
        // Actually, get_tasks returns a vector. We can just call get_tasks("today") etc.
        // This is inefficient (fetching all data) but compliant with the logic I just wrote (which fetches data).
        // To optimize, we should use 'page_size': 1 if possible, but Notion API pagination...
        // The previous JS implementation fetched all results for counts.
        
        let (today, inbox, upcoming) = tokio::join!(
            self.get_tasks("today"),
            self.get_tasks("inbox"),
            self.get_tasks("upcoming")
        );

        Ok(Counts {
            today: today.unwrap_or_default().len(),
            inbox: inbox.unwrap_or_default().len(),
            upcoming: upcoming.unwrap_or_default().len(),
        })
    }
}
