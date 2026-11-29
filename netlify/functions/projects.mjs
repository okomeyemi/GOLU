
import { admin, userFrom, json } from './_shared.mjs';

export default async function handler(event) {
  try {
    if (event.httpMethod && event.httpMethod !== 'GET') {
      return json(405, { error: 'Method not allowed.' });
    }

    const user = await userFrom(event);
    const { db } = admin();

    const params = event.queryStringParameters || {};
    const projectId = params.projectId;

    // If a project ID is supplied, return that project's details and chat.
    if (projectId) {
      const ref = db.collection('projects').doc(projectId);
      const snapshot = await ref.get();

      if (!snapshot.exists) {
        return json(404, { error: 'Project not found.' });
      }

      const project = snapshot.data();

      if (project.uid !== user.uid) {
        return json(403, { error: 'You do not own this project.' });
      }

      const messagesSnapshot = await ref
        .collection('messages')
        .orderBy('createdAt', 'asc')
        .limit(100)
        .get();

      const messages = messagesSnapshot.docs.map(doc => ({
        id: doc.id,
        role: doc.data().role,
        content: doc.data().content,
        createdAt: doc.data().createdAt?.toDate?.()?.toISOString() || null
      }));

      return json(200, {
        project: {
          id: snapshot.id,
          ...project
        },
        messages
      });
    }

    // Otherwise, return the user's project list.
    const snapshot = await db
      .collection('projects')
      .where('uid', '==', user.uid)
      .get();

    const projects = snapshot.docs
      .map(doc => ({
        id: doc.id,
        ...doc.data()
      }))
      .sort((a, b) => {
        const timeA = a.updatedAt?.toMillis?.() || 0;
        const timeB = b.updatedAt?.toMillis?.() || 0;
        return timeB - timeA;
      });

    return json(200, { projects });

  } catch (error) {
    console.error('Project API error:', error);

    return json(error.statusCode || 500, {
      error: error.message || 'Unable to load projects.'
    });
  }
}
