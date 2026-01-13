import type { MetaFunction, ActionFunctionArgs } from "@remix-run/node";
import { useActionData, useLoaderData, Form, useNavigation } from "@remix-run/react";
import { getStore } from "@netlify/blobs";

import Logo from "~/components/Logo";
import Button from "~/components/Button";

interface Document {
  key: string;
  name: string;
  size: number;
  type: string;
  uploadedAt: string;
}

export async function loader() {
  try {
    const store = getStore("documents");
    const { blobs } = await store.list();

    const documents: Document[] = [];
    for (const blob of blobs) {
      const metadata = await store.getMetadata(blob.key);
      if (metadata) {
        documents.push({
          key: blob.key,
          name: (metadata.metadata as { name?: string })?.name || blob.key,
          size: (metadata.metadata as { size?: number })?.size || 0,
          type: (metadata.metadata as { type?: string })?.type || "unknown",
          uploadedAt: (metadata.metadata as { uploadedAt?: string })?.uploadedAt || "",
        });
      }
    }

    // Sort by upload date (newest first)
    documents.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());

    return Response.json({ documents });
  } catch (error) {
    console.error("Error loading documents:", error);
    return Response.json({ documents: [] });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "delete") {
    const key = formData.get("key") as string;
    if (key) {
      try {
        const store = getStore("documents");
        await store.delete(key);
        return Response.json({ success: true, message: "Document deleted" });
      } catch (error) {
        console.error("Error deleting document:", error);
        return Response.json({ success: false, error: "Failed to delete document" }, { status: 500 });
      }
    }
    return Response.json({ success: false, error: "No key provided" }, { status: 400 });
  }

  // Handle file uploads
  const files = formData.getAll("documents") as File[];

  if (!files || files.length === 0 || (files.length === 1 && files[0].size === 0)) {
    return Response.json({ success: false, error: "No files selected" }, { status: 400 });
  }

  const store = getStore("documents");
  const uploadedFiles: string[] = [];
  const errors: string[] = [];

  for (const file of files) {
    if (file.size === 0) continue;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const key = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;

      await store.set(key, new Blob([arrayBuffer]), {
        metadata: {
          name: file.name,
          size: file.size,
          type: file.type || "application/octet-stream",
          uploadedAt: new Date().toISOString(),
        },
      });

      uploadedFiles.push(file.name);
    } catch (error) {
      console.error(`Error uploading ${file.name}:`, error);
      errors.push(file.name);
    }
  }

  if (uploadedFiles.length > 0) {
    return Response.json({
      success: true,
      message: `Uploaded ${uploadedFiles.length} file(s)`,
      uploadedFiles,
      errors: errors.length > 0 ? errors : undefined
    });
  }

  return Response.json({
    success: false,
    error: "Failed to upload files",
    errors
  }, { status: 500 });
}

export const meta: MetaFunction = () => {
  return [
    { title: "Document Upload" },
    { name: "description", content: "Upload and manage your documents" },
  ];
};

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function formatDate(dateString: string): string {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getFileIcon(type: string) {
  if (type.startsWith("image/")) {
    return (
      <svg className="w-8 h-8 text-cyan-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    );
  }
  if (type === "application/pdf") {
    return (
      <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    );
  }
  return (
    <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
}

export default function Index() {
  const { documents } = useLoaderData<{ documents: Document[] }>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();

  const isUploading = navigation.state === "submitting" && navigation.formData?.get("intent") !== "delete";
  const isDeleting = navigation.state === "submitting" && navigation.formData?.get("intent") === "delete";

  return (
    <>
      <nav className="flex justify-center w-full px-4 pt-8">
        <Logo />
      </nav>
      <main className="grow px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Document Upload</h1>
          <p className="text-slate-600 mb-8">Upload and manage your documents. You can upload multiple files at once.</p>

          {/* Upload Form */}
          <Form method="post" encType="multipart/form-data" className="mb-8">
            <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-6">
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center hover:border-cyan-400 transition-colors">
                <svg className="w-12 h-12 text-slate-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <label className="block">
                  <span className="text-slate-700 font-medium">Choose files to upload</span>
                  <input
                    type="file"
                    name="documents"
                    multiple
                    className="mt-2 block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-cyan-50 file:text-cyan-700 hover:file:bg-cyan-100 cursor-pointer"
                  />
                </label>
                <p className="text-sm text-slate-500 mt-2">Upload any type of document</p>
              </div>

              <div className="mt-4 flex justify-end">
                <Button type="submit" loading={isUploading}>
                  {isUploading ? "Uploading..." : "Upload Documents"}
                </Button>
              </div>
            </div>
          </Form>

          {/* Status Message */}
          {actionData && (
            <div className={`mb-6 p-4 rounded-lg ${actionData.success ? "bg-green-50 text-green-800 border border-green-200" : "bg-red-50 text-red-800 border border-red-200"}`}>
              {actionData.success ? actionData.message : actionData.error}
            </div>
          )}

          {/* Document List */}
          <div className="bg-white rounded-lg shadow-sm border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-semibold text-slate-900">
                Uploaded Documents ({documents.length})
              </h2>
            </div>

            {documents.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <svg className="w-16 h-16 text-slate-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p className="text-slate-500">No documents uploaded yet</p>
                <p className="text-sm text-slate-400 mt-1">Upload your first document using the form above</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {documents.map((doc) => (
                  <li key={doc.key} className="px-6 py-4 flex items-center justify-between hover:bg-slate-50">
                    <div className="flex items-center gap-4">
                      {getFileIcon(doc.type)}
                      <div>
                        <p className="font-medium text-slate-900">{doc.name}</p>
                        <p className="text-sm text-slate-500">
                          {formatFileSize(doc.size)} • {formatDate(doc.uploadedAt)}
                        </p>
                      </div>
                    </div>
                    <Form method="post">
                      <input type="hidden" name="intent" value="delete" />
                      <input type="hidden" name="key" value={doc.key} />
                      <button
                        type="submit"
                        className="text-slate-400 hover:text-red-500 transition-colors p-2 cursor-pointer"
                        title="Delete document"
                        disabled={isDeleting}
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </Form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </main>
      <footer className="w-full px-4 pb-8 mx-auto max-w-7xl">
        <p className="text-sm text-center text-slate-500">
          &copy; {new Date().getFullYear()} Netlify. All rights reserved.
        </p>
      </footer>
    </>
  );
}
