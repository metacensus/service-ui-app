import { Notice } from "@metacensus/library-ui";

/** Says the PDF shown is the publication's first file, not the one the run read. */
const PublicationFileNotice = () => (
  <Notice tone="info">
    The run did not record which file it read, so this is the publication's first file. A citation's page and location
    may not match this copy.
  </Notice>
);

export default PublicationFileNotice;
