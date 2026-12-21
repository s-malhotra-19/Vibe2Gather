import { AlertTriangle } from 'lucide-react';

export function ApiNoticeBanner({ message }) {
  return (
    <div className="api-notice" role="alert">
      <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <strong>YouTube API configuration required: </strong>
        {message ||
          'Add your YOUTUBE_API_KEY to the server .env file and restart the backend to enable live search, playlist imports, and genre recommendations.'}
      </div>
    </div>
  );
}
